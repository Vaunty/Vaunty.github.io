import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { TABS } from '../src/content.js';

// Check the built files the reader actually requests, including new pages or formats.
export async function verifyResumePages(outputDirectory) {
  for (const tab of Object.values(TABS)) {
    for (const page of tab.resume?.pages ?? []) {
      const file = await stat(join(outputDirectory, page.image));
      if (!file.isFile() || !file.size) throw new Error(`Empty or invalid résumé preview: ${page.image}`);
    }
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await verifyResumePages(fileURLToPath(new URL('../dist/', import.meta.url)));
}
