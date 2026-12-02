export function MultiFetchButtonPanel() {
  return (
    <div>
      <button onClick={() => fetch('/api/one')}>One</button>
      <button onClick={() => fetch('/api/two')}>Two</button>
      <button onClick={() => fetch('/api/three')}>Three</button>
    </div>
  );
}
