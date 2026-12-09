import { Controller, Get, NotFoundException, Param } from '@nestjs/common';
import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Roles } from '../auth/roles.decorator';

/** Strony dokumentacji: pliki `NN-slug.md`, kolejność z numeru, tytuł z pierwszego nagłówka `# `. */
const DIR = resolve(process.cwd(), 'dokumentacja');

async function pages() {
  const files = (await readdir(DIR)).filter((f) => /^\d+-[a-z0-9-]+\.md$/.test(f)).sort();
  return Promise.all(
    files.map(async (file) => {
      const markdown = await readFile(resolve(DIR, file), 'utf8');
      return {
        slug: file.replace(/^\d+-/, '').replace(/\.md$/, ''),
        title: /^# (.+)$/m.exec(markdown)?.[1].trim() ?? file,
        markdown,
      };
    }),
  );
}

/** Tylko dla admina, więc treść nie trafia do publicznej paczki frontendu. */
@Controller('docs')
@Roles('admin')
export class DocsController {
  @Get()
  async list() {
    return (await pages()).map(({ slug, title }) => ({ slug, title }));
  }

  @Get(':slug')
  async get(@Param('slug') slug: string) {
    // Szukamy po liście plików, więc slug nigdy nie staje się ścieżką (brak ../).
    const page = (await pages()).find((p) => p.slug === slug);
    if (!page) throw new NotFoundException('Nie ma takiej strony dokumentacji');
    return page;
  }
}
