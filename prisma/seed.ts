import { PrismaClient, Skill } from '@prisma/client';

const prisma = new PrismaClient();
const learnerId = 'local-learner';

async function main(): Promise<void> {
  const learner = await prisma.learnerProfile.upsert({
    where: { id: learnerId },
    update: {},
    create: {
      id: learnerId,
      displayName: 'Learner',
      nativeLanguage: 'Vietnamese',
    },
  });

  const targets: Record<Skill, number> = {
    LISTENING: learner.targetListeningBand,
    READING: learner.targetReadingBand,
    WRITING: learner.targetWritingBand,
    SPEAKING: learner.targetSpeakingBand,
    GRAMMAR: learner.targetWritingBand,
    VOCABULARY: learner.targetWritingBand,
  };

  for (const skill of Object.values(Skill)) {
    await prisma.skillState.upsert({
      where: { learnerId_skill: { learnerId, skill } },
      update: { targetBand: targets[skill] },
      create: { learnerId, skill, targetBand: targets[skill] },
    });
  }

  const activeProfile = await prisma.modelProfile.findFirst({ where: { isActive: true } });
  await prisma.modelProfile.upsert({
    where: { id: 'mock-profile' },
    update: {},
    create: {
      id: 'mock-profile',
      learnerId: learner.id,
      name: 'Local Mock',
      providerType: 'MOCK',
      strongModel: 'mock-ielts-examiner',
      fastModel: 'mock-ielts-tutor',
      isActive: !activeProfile,
    },
  });

  console.log(`Seeded ${learner.id}`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
