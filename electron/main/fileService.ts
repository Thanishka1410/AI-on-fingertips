import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import * as electron from 'electron'
import { updateData, readData } from './localDb.js'
import type { ApplyPlanRequest, FileCategory, FileOperation, FileRecord, OrganizationPlan, SearchFilesRequest } from '../shared/types.js'

const { dialog } = electron
const categoryFolders: Record<FileCategory, string[]> = {
  Images: ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.svg', '.heic'],
  Videos: ['.mp4', '.mov', '.avi', '.mkv', '.webm', '.wmv'],
  PDFs: ['.pdf'],
  'Word Documents': ['.doc', '.docx', '.rtf'],
  'Excel Files': ['.xls', '.xlsx', '.csv'],
  PPTs: ['.ppt', '.pptx'],
  'Code Files': ['.js', '.jsx', '.ts', '.tsx', '.py', '.java', '.cs', '.cpp', '.c', '.html', '.css', '.json', '.md'],
  Resumes: [],
  Certificates: [],
  Notes: ['.txt', '.md', '.note'],
  Projects: ['.zip', '.rar', '.7z', '.tar', '.gz'],
  Others: [],
}

const id = () => crypto.randomUUID()

export async function selectFolder(): Promise<string | undefined> {
  const result = await dialog.showOpenDialog({
    title: 'Select a folder for AskMe to scan',
    properties: ['openDirectory'],
  })
  return result.canceled ? undefined : result.filePaths[0]
}

export async function scanFolder(folderPath: string): Promise<OrganizationPlan> {
  const safeRoot = path.resolve(folderPath)
  const entries = await fs.readdir(safeRoot, { withFileTypes: true })
  const files = await Promise.all(
    entries
      .filter((entry) => entry.isFile())
      .map(async (entry) => {
        const filePath = path.join(safeRoot, entry.name)
        const stat = await fs.stat(filePath)
        const extension = path.extname(entry.name).toLowerCase()
        const category = categorize(entry.name, extension)
        return {
          id: id(),
          name: entry.name,
          suggestedName: suggestName(entry.name, category),
          extension,
          path: filePath,
          directory: safeRoot,
          size: stat.size,
          modifiedAt: stat.mtime.toISOString(),
          mimeHint: extension ? extension.slice(1).toUpperCase() : 'FILE',
          category,
        } satisfies FileRecord
      }),
  )

  await markDuplicates(files)

  const plan: OrganizationPlan = {
    id: id(),
    folderPath: safeRoot,
    createdAt: new Date().toISOString(),
    files,
  }

  await updateData((data) => {
    data.recentPlans = [plan, ...data.recentPlans.filter((item) => item.folderPath !== safeRoot)].slice(0, 10)
  })

  return plan
}

export async function applyPlan(request: ApplyPlanRequest): Promise<{ applied: FileOperation[] }> {
  const data = await readData()
  const plan = data.recentPlans.find((item) => item.id === request.planId)
  if (!plan) {
    throw new Error('Organization plan not found. Scan the folder again.')
  }

  const selected = plan.files.filter((file) => request.fileIds.includes(file.id))
  const operations: FileOperation[] = []

  for (const file of selected) {
    const root = path.resolve(plan.folderPath)
    const currentPath = path.resolve(file.path)
    assertInside(root, currentPath)

    const targetDir = path.join(root, file.category)
    const targetPath = await uniquePath(path.join(targetDir, file.suggestedName))
    await fs.mkdir(targetDir, { recursive: true })
    await fs.rename(currentPath, targetPath)

    operations.push({
      id: id(),
      type: currentPath === targetPath ? 'rename' : 'move',
      fromPath: currentPath,
      toPath: targetPath,
    })
  }

  if (operations.length > 0) {
    await updateData((stored) => {
      stored.undoStack = [
        {
          id: id(),
          createdAt: new Date().toISOString(),
          operations,
        },
        ...stored.undoStack,
      ].slice(0, 20)
    })
  }

  return { applied: operations }
}

export async function undoLastAction(): Promise<{ undone: FileOperation[] }> {
  const data = await readData()
  const [last] = data.undoStack
  if (!last) {
    return { undone: [] }
  }

  const undone: FileOperation[] = []
  for (const operation of [...last.operations].reverse()) {
    try {
      await fs.mkdir(path.dirname(operation.fromPath), { recursive: true })
      await fs.rename(operation.toPath, operation.fromPath)
      undone.push(operation)
    } catch {
      // Keep undo best-effort because files may have been moved externally.
    }
  }

  await updateData((stored) => {
    stored.undoStack = stored.undoStack.filter((item) => item.id !== last.id)
  })

  return { undone }
}

export async function searchFiles(request: SearchFilesRequest): Promise<FileRecord[]> {
  const data = await readData()
  const query = request.query.trim().toLowerCase()
  return data.recentPlans
    .flatMap((plan) => plan.files)
    .filter((file) => {
      const categoryMatch = !request.category || request.category === 'All' || file.category === request.category
      const queryMatch =
        !query ||
        file.name.toLowerCase().includes(query) ||
        file.extension.toLowerCase().includes(query) ||
        file.category.toLowerCase().includes(query)
      return categoryMatch && queryMatch
    })
    .slice(0, 200)
}

export async function summarizeDocument(filePath: string): Promise<string> {
  const extension = path.extname(filePath).toLowerCase()
  if (!['.txt', '.md', '.json', '.csv', '.log'].includes(extension)) {
    return 'AskMe can summarize text-like files locally. For binary documents, connect a document parser before summarizing.'
  }
  const content = await fs.readFile(filePath, 'utf8')
  const compact = content.replace(/\s+/g, ' ').slice(0, 1200)
  return compact || 'The file is empty.'
}

function categorize(name: string, extension: string): FileCategory {
  const lower = name.toLowerCase()
  if (lower.includes('resume') || lower.includes('cv')) return 'Resumes'
  if (lower.includes('certificate') || lower.includes('certification')) return 'Certificates'
  if (lower.includes('notes') || lower.includes('meeting') || lower.includes('todo')) return 'Notes'

  for (const [category, extensions] of Object.entries(categoryFolders) as [FileCategory, string[]][]) {
    if (extensions.includes(extension)) return category
  }
  return 'Others'
}

function suggestName(fileName: string, category: FileCategory): string {
  const extension = path.extname(fileName)
  const base = path.basename(fileName, extension)
  const clean = base
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
  return `${category.replace(/\s+/g, '-')}-${clean || 'File'}${extension}`
}

async function markDuplicates(files: FileRecord[]): Promise<void> {
  const bySize = new Map<number, FileRecord[]>()
  for (const file of files) {
    bySize.set(file.size, [...(bySize.get(file.size) ?? []), file])
  }

  for (const group of bySize.values()) {
    if (group.length < 2) continue
    const hashes = new Map<string, FileRecord[]>()
    for (const file of group) {
      const hash = await hashFile(file.path)
      hashes.set(hash, [...(hashes.get(hash) ?? []), file])
    }
    for (const [hash, duplicates] of hashes) {
      if (duplicates.length > 1) {
        duplicates.forEach((file) => {
          file.duplicateGroup = hash.slice(0, 10)
        })
      }
    }
  }
}

async function hashFile(filePath: string): Promise<string> {
  const buffer = await fs.readFile(filePath)
  return crypto.createHash('sha256').update(buffer).digest('hex')
}

async function uniquePath(targetPath: string): Promise<string> {
  const parsed = path.parse(targetPath)
  let candidate = targetPath
  let index = 1
  while (await exists(candidate)) {
    candidate = path.join(parsed.dir, `${parsed.name}-${index}${parsed.ext}`)
    index += 1
  }
  return candidate
}

async function exists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath)
    return true
  } catch {
    return false
  }
}

function assertInside(root: string, target: string): void {
  const relative = path.relative(root, target)
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error('Blocked file operation outside the selected folder.')
  }
}
