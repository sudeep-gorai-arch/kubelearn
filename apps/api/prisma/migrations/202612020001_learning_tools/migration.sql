ALTER TABLE "User" ADD COLUMN "weeklyGoal" INTEGER NOT NULL DEFAULT 5 CHECK ("weeklyGoal" BETWEEN 1 AND 7);
CREATE TABLE "LearningBookmark" ("userId" TEXT NOT NULL,"lessonId" TEXT NOT NULL,CONSTRAINT "LearningBookmark_pkey" PRIMARY KEY ("userId","lessonId"),CONSTRAINT "LearningBookmark_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE);
CREATE INDEX "QuizAttempt_userId_createdAt_idx" ON "QuizAttempt"("userId","createdAt");
REVOKE ALL ON TABLE "LearningBookmark" FROM PUBLIC, anon, authenticated;
