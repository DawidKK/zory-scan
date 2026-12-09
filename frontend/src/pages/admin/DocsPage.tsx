import { useEffect, useId, useState } from 'react';
import { Link, Navigate, NavLink, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { api } from '../../lib/api';

/** Diagram z bloku ```mermaid. Biblioteka waży ok. 1 MB, więc ładujemy ją dopiero tutaj. */
function Diagram({ code }: { code: string }) {
  const id = `mermaid-${useId().replace(/:/g, '')}`;
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    import('mermaid')
      .then(async ({ default: mermaid }) => {
        const dark = document.documentElement.dataset.theme === 'dark';
        mermaid.initialize({ startOnLoad: false, theme: dark ? 'dark' : 'neutral', fontFamily: 'inherit' });
        const { svg } = await mermaid.render(id, code);
        if (alive) setSvg(svg);
      })
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, [id, code]);

  if (error) return <pre>{code}</pre>;
  return svg ? <div className="doc-diagram" dangerouslySetInnerHTML={{ __html: svg }} /> : <div className="doc-diagram" />;
}

export function DocsPage() {
  const { slug } = useParams();
  const list = useQuery({ queryKey: ['docs'], queryFn: api.docs });
  const page = useQuery({ queryKey: ['docs', slug], queryFn: () => api.doc(slug!), enabled: !!slug });

  // /admin/dokumentacja → pierwsza strona
  if (!slug && list.data?.length) return <Navigate to={`/admin/dokumentacja/${list.data[0].slug}`} replace />;

  return (
    <div className="page">
      <header className="topbar">
        <h1 className="topbar-title">Dokumentacja</h1>
      </header>
      <div className="docs">
        <nav className="docs-nav">
          {list.data?.map((p) => (
            <NavLink key={p.slug} to={`/admin/dokumentacja/${p.slug}`} className={({ isActive }) => `nav-item ${isActive ? 'nav-item-active' : ''}`}>
              {p.title}
            </NavLink>
          ))}
        </nav>
        <article className="doc">
          {(list.isLoading || page.isLoading) && <div className="empty">Wczytywanie…</div>}
          {(list.error ?? page.error) && <div className="empty form-error">{(list.error ?? page.error)!.message}</div>}
          {page.data && (
            <Markdown
              remarkPlugins={[remarkGfm]}
              components={{
                // Diagram nie może siedzieć w <pre> (monospace, przewijanie, tło bloku kodu).
                pre: ({ node, children }) => {
                  const code = node?.children[0];
                  const cls = code?.type === 'element' ? code.properties.className : undefined;
                  return Array.isArray(cls) && cls.includes('language-mermaid') ? <>{children}</> : <pre>{children}</pre>;
                },
                code: ({ className, children }) =>
                  className === 'language-mermaid' ? <Diagram code={String(children).trim()} /> : <code className={className}>{children}</code>,
                // Link do innej strony dokumentacji piszemy w Markdown krótko: [Słownik](slownik).
                a: ({ href = '', children }) =>
                  /^[a-z0-9-]+$/.test(href) ? (
                    <Link to={`/admin/dokumentacja/${href}`}>{children}</Link>
                  ) : (
                    <a href={href} target="_blank" rel="noreferrer">
                      {children}
                    </a>
                  ),
              }}
            >
              {page.data.markdown}
            </Markdown>
          )}
        </article>
      </div>
    </div>
  );
}
