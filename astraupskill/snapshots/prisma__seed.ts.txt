import { PrismaClient } from "@prisma/client";
import * as bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  console.log("🌱 Starting seed...");

  // Create default user
  const hashedPassword = await bcrypt.hash("password123", 10);
  const user = await prisma.user.upsert({
    where: { email: "dev@test.com" },
    update: {},
    create: {
      email: "dev@test.com",
      name: "Dev User",
      password: hashedPassword,
    },
  });

  console.log("✓ Created user:", user.email);

  // Create sample project
  const project = await prisma.project.create({
    data: {
      name: "Sample Project",
      description: "A sample project to get started",
      color: "#3B82F6",
      ownerId: user.id,
      columns: {
        create: [
          { name: "Backlog", position: 0 },
          { name: "In Progress", position: 1 },
          { name: "Done", position: 2 },
        ],
      },
      members: {
        create: [
          { name: "John", color: "#3B82F6" },
          { name: "Jane", color: "#10B981" },
          { name: "Alex", color: "#F59E0B" },
        ],
      },
    },
    include: {
      columns: true,
      members: true,
    },
  });

  console.log("✓ Created project:", project.name);

  // Create sample tickets
  const backlog = project.columns.find((c) => c.name === "Backlog")!;
  const inProgress = project.columns.find((c) => c.name === "In Progress")!;
  const done = project.columns.find((c) => c.name === "Done")!;
  const john = project.members.find((m) => m.name === "John")!;
  const jane = project.members.find((m) => m.name === "Jane")!;

  const ticket1 = await prisma.ticket.create({
    data: {
      title: "Set up project structure",
      description: "Initialize the project with Next.js, Prisma, and Tailwind",
      projectId: project.id,
      columnId: done.id,
      assigneeId: john.id,
      position: 0,
      timeEntries: {
        create: [
          {
            startTime: new Date("2024-01-05T09:00:00"),
            endTime: new Date("2024-01-05T11:30:00"),
            duration: 9000, // 2.5 hours
            notes: "Set up initial project structure",
            isManual: true,
          },
        ],
      },
    },
  });

  const ticket2 = await prisma.ticket.create({
    data: {
      title: "Design database schema",
      description: "Create Prisma schema for all entities",
      projectId: project.id,
      columnId: done.id,
      assigneeId: jane.id,
      position: 1,
      timeEntries: {
        create: [
          {
            startTime: new Date("2024-01-05T14:00:00"),
            endTime: new Date("2024-01-05T16:00:00"),
            duration: 7200, // 2 hours
            notes: "Designed and tested schema",
            isManual: true,
          },
        ],
      },
    },
  });

  const ticket3 = await prisma.ticket.create({
    data: {
      title: "Implement project API",
      description: "Create CRUD endpoints for projects",
      projectId: project.id,
      columnId: inProgress.id,
      assigneeId: john.id,
      position: 0,
    },
  });

  const ticket4 = await prisma.ticket.create({
    data: {
      title: "Build kanban board UI",
      description: "Implement drag and drop board with @dnd-kit",
      projectId: project.id,
      columnId: backlog.id,
      assigneeId: jane.id,
      position: 0,
    },
  });

  const ticket5 = await prisma.ticket.create({
    data: {
      title: "Add time tracking",
      description: "Implement timer and manual time entry features",
      projectId: project.id,
      columnId: backlog.id,
      position: 1,
    },
  });

  console.log("✓ Created 5 sample tickets");
  console.log("✓ Created 2 time entries");
  console.log("");
  console.log("🎉 Seed completed successfully!");
  console.log("");
  console.log("📝 Login credentials:");
  console.log("   Email: dev@test.com");
  console.log("   Password: password123");
}

main()
  .catch((e) => {
    console.error("Error during seed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
