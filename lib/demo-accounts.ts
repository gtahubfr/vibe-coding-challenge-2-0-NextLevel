import type { UserRole } from "./auth";

/**
 * PUBLIC PROTOTYPE DEMO ACCOUNTS
 * WARNING: These credentials are intentionally public for hackathon prototype
 * evaluation only. Never use these accounts or passwords in production.
 */
export interface DemoAccountDefinition {
  id: string;
  label: string;
  name: string;
  email: string;
  password: string;
  role: UserRole;
  subtitle: string;
  playerProfile?: {
    sport: string;
    position: string;
    jerseyNumber: number;
    status: "active" | "injured" | "trial" | "inactive";
    bio: string;
  };
}

export const DEMO_ACCOUNTS: readonly DemoAccountDefinition[] = [
  {
    id: "coach-1",
    label: "Demo Account",
    name: "Coach Alex Morgan",
    email: "coach1@example.com",
    password: "Coach@12345",
    role: "coach",
    subtitle: "Head Coach 1",
  },
  {
    id: "coach-2",
    label: "Demo Account",
    name: "Coach Jordan Lee",
    email: "coach2@example.com",
    password: "Coach@12345",
    role: "coach",
    subtitle: "Assistant Coach 2",
  },
  {
    id: "player-1",
    label: "Demo Account",
    name: "Player Marcus Sterling",
    email: "player1@example.com",
    password: "Player@12345",
    role: "player",
    subtitle: "Football • Forward (#10)",
    playerProfile: {
      sport: "Football",
      position: "Forward",
      jerseyNumber: 10,
      status: "active",
      bio: "Prototype demo athlete 1 (Football Forward).",
    },
  },
  {
    id: "player-2",
    label: "Demo Account",
    name: "Player Elena Vance",
    email: "player2@example.com",
    password: "Player@12345",
    role: "player",
    subtitle: "Basketball • Point Guard (#23)",
    playerProfile: {
      sport: "Basketball",
      position: "Point Guard",
      jerseyNumber: 23,
      status: "trial",
      bio: "Prototype demo athlete 2 (Basketball Point Guard).",
    },
  },
  {
    id: "scout-1",
    label: "Demo Account",
    name: "Scout Sarah Jenkins",
    email: "scout1@example.com",
    password: "Scout@12345",
    role: "scout",
    subtitle: "Regional Scout 1",
  },
  {
    id: "scout-2",
    label: "Demo Account",
    name: "Scout David Chen",
    email: "scout2@example.com",
    password: "Scout@12345",
    role: "scout",
    subtitle: "Performance Scout 2",
  },
] as const;

export function getDemoAccountsByRole(role: UserRole): DemoAccountDefinition[] {
  return DEMO_ACCOUNTS.filter((account) => account.role === role);
}
