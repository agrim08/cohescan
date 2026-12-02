import { useState, useEffect } from 'react';
import { api } from './api';

declare function useQuery(opts: { queryKey: string[]; queryFn: () => Promise<unknown> }): { data: unknown };

export function useUsers() {
  const [users, setUsers] = useState<string[]>([]);
  useEffect(() => {
    fetch('/api/users')
      .then((r) => r.json())
      .then(setUsers);
  }, []);
  return users;
}

export function ClickHandlerFetch() {
  const [saved, setSaved] = useState(false);
  const onSave = () => {
    fetch('/api/save', { method: 'POST' }).then(() => setSaved(true));
  };
  return <button onClick={onSave}>{String(saved)}</button>;
}

export function QueryLibraryComponent() {
  const { data } = useQuery({
    queryKey: ['users'],
    queryFn: () => fetch('/api/users').then((r) => r.json()),
  });
  return <div>{String(data)}</div>;
}

export async function ServerComponentPage() {
  const res = await fetch('/api/server-data');
  const text = await res.text();
  return <main>{text}</main>;
}

export function LocalWrapperConsumer() {
  const [items, setItems] = useState<string[]>([]);
  useEffect(() => {
    api.get('/items').then(setItems);
  }, []);
  return <div>{items.length}</div>;
}
