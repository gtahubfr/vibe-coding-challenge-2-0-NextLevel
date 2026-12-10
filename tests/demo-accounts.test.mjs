import test from "node:test";
import assert from "node:assert/strict";

process.env.SESSION_SECRET =
  "super_secure_test_session_secret_with_more_than_32_characters_for_hmac";
process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/test";

function createInMemoryDemoStores(initialUsers = []) {
  let idSeq = 1;
  const users = new Map(initialUsers.map((u) => [u.email, { ...u }]));
  const players = new Map();

  const UserModel = {
    async findOne({ email }) {
      return users.get(email) ?? null;
    },
    async findOneAndUpdate({ email }, update, options) {
      const existing = users.get(email);
      if (existing) {
        const updated = { ...existing, ...(update.$set || {}) };
        users.set(email, updated);
        return updated;
      }
      if (!options?.upsert) return null;
      const id = `user_${idSeq++}`;
      const created = {
        _id: { toString: () => id },
        isDemo: false,
        ...(update.$set || {}),
      };
      users.set(email, created);
      return created;
    },
  };

  const PlayerModel = {
    async findOneAndUpdate({ userId }, update, options) {
      const key = userId.toString();
      const existing = players.get(key);
      if (existing) {
        return existing;
      }
      if (!options?.upsert) return null;
      const id = `player_${idSeq++}`;
      const created = {
        _id: { toString: () => id },
        ...(update.$setOnInsert || {}),
      };
      players.set(key, created);
      return created;
    },
  };

  return { users, players, UserModel, PlayerModel };
}

test("Demo account definitions cover 2 accounts per role with distinct emails", async () => {
  const { DEMO_ACCOUNTS, getDemoAccountsByRole } = await import(
    "../lib/demo-accounts.ts"
  );

  assert.strictEqual(DEMO_ACCOUNTS.length, 6);

  const coaches = getDemoAccountsByRole("coach");
  const players = getDemoAccountsByRole("player");
  const scouts = getDemoAccountsByRole("scout");

  assert.deepStrictEqual(
    coaches.map((a) => a.email),
    ["coach1@example.com", "coach2@example.com"]
  );
  assert.deepStrictEqual(
    players.map((a) => a.email),
    ["player1@example.com", "player2@example.com"]
  );
  assert.deepStrictEqual(
    scouts.map((a) => a.email),
    ["scout1@example.com", "scout2@example.com"]
  );

  for (const account of DEMO_ACCOUNTS) {
    assert.strictEqual(account.label, "Demo Account");
  }
});

test("seedDemoAccounts is idempotent, hashes passwords, separates player profiles, and preserves real users", async () => {
  const { seedDemoAccounts } = await import("../scripts/seed-demo.mjs");
  const { verifyPassword } = await import("../lib/auth.ts");

  const realUser = {
    _id: { toString: () => "real_user_1" },
    name: "Real Coach",
    email: "real.coach@academy.com",
    passwordHash: "$2b$12$existinghash",
    role: "coach",
    isDemo: false,
  };

  const { users, players, UserModel, PlayerModel } = createInMemoryDemoStores([
    realUser,
  ]);

  const firstRun = await seedDemoAccounts({
    UserModel,
    PlayerModel,
    hashFn: async (pwd) => `hashed:${pwd}`,
  });

  assert.strictEqual(firstRun.length, 6);
  assert.strictEqual(users.size, 7); // 1 real + 6 demo
  assert.strictEqual(players.size, 2); // player1 + player2

  // Real user record untouched
  assert.deepStrictEqual(users.get("real.coach@academy.com"), realUser);

  // Separate player profiles
  const p1User = users.get("player1@example.com");
  const p2User = users.get("player2@example.com");
  assert.notStrictEqual(p1User._id.toString(), p2User._id.toString());

  const p1Profile = players.get(p1User._id.toString());
  const p2Profile = players.get(p2User._id.toString());
  assert.notStrictEqual(p1Profile._id.toString(), p2Profile._id.toString());
  assert.notStrictEqual(p1Profile.sport, p2Profile.sport);
  assert.notStrictEqual(p1Profile.jerseyNumber, p2Profile.jerseyNumber);

  // Idempotent second run
  const secondRun = await seedDemoAccounts({
    UserModel,
    PlayerModel,
    hashFn: async (pwd) => `hashed:${pwd}`,
  });

  assert.strictEqual(secondRun.length, 6);
  assert.strictEqual(users.size, 7);
  assert.strictEqual(players.size, 2);
  assert.ok(secondRun.every((item) => item.existed === true));
  assert.strictEqual(secondRun[2].userId, firstRun[2].userId);
  assert.strictEqual(secondRun[2].playerId, firstRun[2].playerId);

  // Verify real bcrypt hashing with default hashPassword on a single account
  const { UserModel: BcryptUserModel, PlayerModel: BcryptPlayerModel, users: bcryptUsers } =
    createInMemoryDemoStores();
  const { DEMO_ACCOUNTS } = await import("../lib/demo-accounts.ts");

  await seedDemoAccounts({
    UserModel: BcryptUserModel,
    PlayerModel: BcryptPlayerModel,
    accounts: [DEMO_ACCOUNTS[0]],
  });

  const seededCoach = bcryptUsers.get("coach1@example.com");
  assert.ok(seededCoach.passwordHash.startsWith("$2"));
  assert.notStrictEqual(seededCoach.passwordHash, DEMO_ACCOUNTS[0].password);
  assert.strictEqual(
    await verifyPassword(DEMO_ACCOUNTS[0].password, seededCoach.passwordHash),
    true
  );
  assert.strictEqual(seededCoach.isDemo, true);
});

test("seedDemoAccounts refuses to overwrite an existing non-demo account", async () => {
  const { seedDemoAccounts } = await import("../scripts/seed-demo.mjs");
  const { UserModel, PlayerModel } = createInMemoryDemoStores([
    {
      _id: { toString: () => "existing_non_demo" },
      name: "Existing User",
      email: "coach1@example.com",
      passwordHash: "secret",
      role: "coach",
      isDemo: false,
    },
  ]);

  await assert.rejects(
    async () =>
      seedDemoAccounts({
        UserModel,
        PlayerModel,
        hashFn: async (pwd) => `hashed:${pwd}`,
      }),
    /Refusing to overwrite existing non-demo account/
  );
});

test("All six demo accounts authenticate, persist sessions, clear on logout, and enforce role restrictions", async () => {
  const { DEMO_ACCOUNTS } = await import("../lib/demo-accounts.ts");
  const {
    hashPassword,
    verifyPassword,
    createSessionToken,
    verifySessionToken,
    getSessionCookieOptions,
    assertRole,
  } = await import("../lib/auth.ts");

  // Hash once with real bcryptjs for one account per password group and verify all 6
  const hashesByPassword = new Map();
  for (const account of DEMO_ACCOUNTS) {
    if (!hashesByPassword.has(account.password)) {
      hashesByPassword.set(account.password, await hashPassword(account.password));
    }
    const storedHash = hashesByPassword.get(account.password);

    // Password authentication
    assert.strictEqual(await verifyPassword(account.password, storedHash), true);
    assert.strictEqual(await verifyPassword("WrongPass123!", storedHash), false);

    // Session token creation and persistence verification
    const token = createSessionToken({
      userId: `demo_${account.id}`,
      email: account.email,
      name: account.name,
      role: account.role,
    });
    const session = verifySessionToken(token);
    assert.ok(session, `Session should verify for ${account.email}`);
    assert.strictEqual(session.email, account.email);
    assert.strictEqual(session.role, account.role);

    // Role restriction: user can access own role, rejected for other roles
    assert.doesNotThrow(() => assertRole(session, [account.role]));
    const otherRoles = ["coach", "player", "scout"].filter(
      (r) => r !== account.role
    );
    for (const forbiddenRole of otherRoles) {
      assert.throws(
        () => assertRole(session, [forbiddenRole]),
        (err) => err.message === "FORBIDDEN"
      );
    }
  }

  // Logout cookie clearing configuration
  const logoutCookie = getSessionCookieOptions(0);
  assert.strictEqual(logoutCookie.httpOnly, true);
  assert.strictEqual(logoutCookie.sameSite, "lax");
  assert.strictEqual(logoutCookie.maxAge, 0);
});
