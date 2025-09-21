import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import * as unzipper from 'unzipper';
import simpleGit from 'simple-git';
import config from '../../config';

export interface RepoInfo {
  id: string;
  path: string;
  source: 'zip' | 'git';
  timestamp: number;
}

/**
 * Materializes a repository from a ZIP file
 */
export async function extractZipRepo(zipPath: string): Promise<RepoInfo> {
  const repoId = uuidv4();
  const repoPath = path.join(config.workDir, repoId);

  await fs.createReadStream(zipPath)
    .pipe(unzipper.Extract({ path: repoPath }))
    .promise();
  
  return {
    id: repoId,
    path: repoPath,
    source: 'zip',
    timestamp: Date.now()
  };
}

/**
 * Clones a Git repository
 */
export async function cloneGitRepo(gitUrl: string): Promise<RepoInfo> {
  const repoId = uuidv4();
  const repoPath = path.join(config.workDir, repoId);
  
  // Create the directory
  fs.mkdirSync(repoPath, { recursive: true });
  
  // Clone the repository
  const git = simpleGit();
  await git.clone(gitUrl, repoPath, ['--depth', '1']);
  
  return {
    id: repoId,
    path: repoPath,
    source: 'git',
    timestamp: Date.now()
  };
}

/**
 * Lists all files in a directory recursively
 */
export function listFilesRecursively(dir: string, fileList: string[] = []): string[] {
  const files = fs.readdirSync(dir);
  
  files.forEach(file => {
    const filePath = path.join(dir, file);
    
    // Skip node_modules and hidden files/directories
    if (file.startsWith('.') || file === 'node_modules') {
      return;
    }
    
    if (fs.statSync(filePath).isDirectory()) {
      fileList = listFilesRecursively(filePath, fileList);
    } else {
      fileList.push(filePath);
    }
  });
  
  return fileList;
}

/**
 * Check if a file is considered "custom" based on path or naming convention
 */
export function isCustomFile(filePath: string): boolean {
  // File is in a 'custom' directory
  if (filePath.includes('/custom/')) {
    return true;
  }
  
  // File name starts with 'Z'
  const fileName = path.basename(filePath);
  if (fileName.startsWith('Z')) {
    return true;
  }
  
  return false;
}

/**
 * Cleanup a repository by removing it from the filesystem
 */
export function cleanupRepo(repoId: string): boolean {
  const repoPath = path.join(config.workDir, repoId);
  
  if (fs.existsSync(repoPath)) {
    fs.rmSync(repoPath, { recursive: true, force: true });
    return true;
  }
  
  return false;
}