export async function SafeServerComponent() {
  const a = await fetch('https://example.com/a');
  const b = await fetch('https://example.com/b');
  const c = await fetch('https://example.com/c');
  return (
    <main>
      {a.status}-{b.status}-{c.status}
    </main>
  );
}
