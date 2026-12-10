#!/usr/bin/env node

/**
 * Academy Desk - Idempotent Prototype Demo Accounts Seed Script
 *
 * WARNING: Seeds public hackathon prototype demo accounts only.
 * These credentials are public and MUST NOT be used in production.
 *
 * Usage:
 *   npm run seed:demo
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { connectToDatabase } from "../lib/mongodb.ts";
import { User } from "../models/User.ts";
import { Player } from "../models/Player.ts";
import { hashPassword } from "../lib/auth.ts";
import { DEMO_ACCOUNTS } from "../lib/demo-accounts.ts";

function loadEnvIfPresent() {
  if (typeof process.loadEnvFile !== "function") return;
  for (const filename of [".env.local", ".env"]) {
    const filePath = path.resolve(process.cwd(), filename);
    if (fs.existsSync(filePath)) {
      process.loadEnvFile(filePath);
      break;
    }
  }
}

export async function seedDemoAccounts({
  UserModel = User,
  PlayerModel = Player,
  hashFn = hashPassword,
  accounts = DEMO_ACCOUNTS,
} = {}) {
  const results = [];

  for (const account of accounts) {
    const email = account.email.toLowerCase().trim();
    const existing = await UserModel.findOne({ email });

    if (existing && existing.isDemo === false) {
      throw new Error(
        `Refusing to overwrite existing non-demo account for ${email}`
      );
    }

    const passwordHash = await hashFn(account.password);
    const user = await UserModel.findOneAndUpdate(
      { email },
      {
        $set: {
          name: account.name,
          email,
          passwordHash,
          role: account.role,
          isDemo: true,
        },
      },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
    );

    let playerId = null;
    if (account.role === "player" && account.playerProfile) {
      const player = await PlayerModel.findOneAndUpdate(
        { userId: user._id },
        {
          $setOnInsert: {
            userId: user._id,
            sport: account.playerProfile.sport,
            position: account.playerProfile.position,
            jerseyNumber: account.playerProfile.jerseyNumber,
            status: account.playerProfile.status,
            bio: account.playerProfile.bio,
          },
        },
        { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
      );
      playerId = player._id.toString();
    }

    results.push({
      email: user.email,
      name: user.name,
      role: user.role,
      isDemo: true,
      userId: user._id.toString(),
      playerId,
      existed: Boolean(existing),
    });
  }

  return results;
}

async function main() {
  loadEnvIfPresent();
  await connectToDatabase();

  console.log("Seeding 6 prototype demo accounts (Coach, Player, Scout)...");
  const results = await seedDemoAccounts();

  for (const item of results) {
    const action = item.existed ? "updated" : "created";
    const profileSuffix = item.playerId ? ` | player=${item.playerId}` : "";
    console.log(
      `- [${item.role.toUpperCase()}] ${item.name} (${item.email}) ${action}${profileSuffix}`
    );
  }

  console.log(
    "\nDemo accounts seeded successfully. Reminder: Public prototype credentials must NOT be used in production."
  );
  process.exit(0);
}

const isEntryPoint =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntryPoint) {
  main().catch((err) => {
    console.error("Demo seeding failed:", err.message);
    process.exit(1);
  });
}
