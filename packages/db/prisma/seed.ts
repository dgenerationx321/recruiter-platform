// Seed entry point (pnpm db:seed). System roles, permissions and masters are added with the
// Auth/IAM and Masters phases; seeding must stay idempotent (upserts only).
function main(): void {
  process.stdout.write('Nothing to seed yet.\n');
}

main();
