export default function RedmineLink({ value }: { value?: string | null }) {
  if (!value?.trim()) return null;
  let url: URL;
  try {
    const address = value.trim();
    url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(address) ? address : `https://${address}`);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  } catch {
    return null;
  }
  const issue = url.pathname.match(/\/(\d+)\/?$/)?.[1];
  return <a className="redmine-link" href={url.href} target="_blank" rel="noopener noreferrer" draggable={false}
    aria-label={issue ? `Открыть задачу №${issue} в Redmine` : 'Открыть в Redmine'}>
    <img src="/redmine.ico" width="14" height="14" alt="" />
    {issue ? `#${issue}` : 'Redmine'}
  </a>;
}
