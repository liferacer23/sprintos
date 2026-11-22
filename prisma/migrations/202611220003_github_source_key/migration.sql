-- AlterTable
ALTER TABLE "Issue" ADD COLUMN     "githubKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Issue_workspaceId_githubKey_key" ON "Issue"("workspaceId", "githubKey");

