import { tool } from "ai";
import { simpleGit } from "simple-git";
import { z } from "zod";
import { writeFileSync } from "fs";
import { join } from "path";

const excludeFiles = ["dist", "bun.lock"];

const fileChange = z.object({
  rootDir: z.string().min(1).describe("The root directory"),
});

const commitMessageInput = z.object({
  changes: z.array(z.object({
    file: z.string(),
    diff: z.string()
  })).describe("Array of file changes with their diffs"),
  type: z.enum(["feat", "fix", "docs", "style", "refactor", "test", "chore"]).optional().describe("Type of commit (conventional commits)"),
});

const markdownOutput = z.object({
  content: z.string().describe("The markdown content to write"),
  filename: z.string().describe("The filename for the markdown file (without extension)"),
  outputDir: z.string().describe("The directory to save the markdown file"),
});

type FileChange = z.infer<typeof fileChange>;
type CommitMessageInput = z.infer<typeof commitMessageInput>;
type MarkdownOutput = z.infer<typeof markdownOutput>;

async function getFileChangesInDirectory({ rootDir }: FileChange) {
  const git = simpleGit(rootDir);
  const summary = await git.diffSummary();
  const diffs: { file: string; diff: string }[] = [];

  for (const file of summary.files) {
    if (excludeFiles.includes(file.file)) continue;
    const diff = await git.diff(["--", file.file]);
    diffs.push({ file: file.file, diff });
  }

  return diffs;
}

async function generateCommitMessage({ changes, type = "feat" }: CommitMessageInput) {
  const filesChanged = changes.map(change => change.file);
  const totalFiles = filesChanged.length;
  
  // Analyze changes to determine the main action
  const hasNewFiles = changes.some(change => change.diff.includes("new file mode"));
  const hasDeletedFiles = changes.some(change => change.diff.includes("deleted file mode"));
  const hasModifications = changes.some(change => 
    change.diff.includes("@@") && !change.diff.includes("new file mode") && !change.diff.includes("deleted file mode")
  );

  let commitType = type;
  let description = "";

  if (hasNewFiles && hasModifications) {
    description = `add new features and update existing code in ${totalFiles} files`;
  } else if (hasNewFiles) {
    description = `add new files: ${filesChanged.slice(0, 3).join(", ")}${totalFiles > 3 ? ` and ${totalFiles - 3} more` : ""}`;
  } else if (hasDeletedFiles) {
    commitType = "chore";
    description = `remove files: ${filesChanged.slice(0, 3).join(", ")}${totalFiles > 3 ? ` and ${totalFiles - 3} more` : ""}`;
  } else if (hasModifications) {
    description = `update ${totalFiles === 1 ? filesChanged[0] : `${totalFiles} files`}`;
  } else {
    description = `modify ${totalFiles} files`;
  }

  const commitMessage = `${commitType}: ${description}`;
  
  return {
    message: commitMessage,
    filesAffected: filesChanged,
    summary: `Generated commit message for ${totalFiles} file(s)`
  };
}

async function writeMarkdownFile({ content, filename, outputDir }: MarkdownOutput) {
  const fullPath = join(outputDir, `${filename}.md`);
  
  try {
    writeFileSync(fullPath, content, 'utf8');
    return {
      success: true,
      filePath: fullPath,
      message: `Successfully wrote markdown file to ${fullPath}`
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error occurred",
      message: `Failed to write markdown file to ${fullPath}`
    };
  }
}

export const getFileChangesInDirectoryTool = tool({
  description: "Gets the code changes made in given directory",
  inputSchema: fileChange,
  execute: getFileChangesInDirectory,
});

export const generateCommitMessageTool = tool({
  description: "Generates a conventional commit message based on file changes",
  inputSchema: commitMessageInput,
  execute: generateCommitMessage,
});

export const writeMarkdownFileTool = tool({
  description: "Writes content to a markdown file in the specified directory",
  inputSchema: markdownOutput,
  execute: writeMarkdownFile,
});