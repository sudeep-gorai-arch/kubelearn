ALTER TABLE "User" ADD COLUMN "learningMode" TEXT NOT NULL DEFAULT 'guided' CHECK ("learningMode" IN ('guided', 'visual'));
