import { prisma } from './src/config/prisma';

async function main() {
  const result = await prisma.activity.updateMany({
    data: { lat: 20.5937, lng: 78.9629, status: 'PUBLIC' }
  });
  console.log("Database successfully updated:", result);
}

main().catch(console.error).finally(() => prisma.$disconnect());
