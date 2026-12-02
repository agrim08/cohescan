import { useState, useEffect } from 'react';
import axios from 'axios';

export function UsersList() {
  const [users, setUsers] = useState<string[]>([]);
  const [org, setOrg] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/users')
      .then((res) => res.json())
      .then(setUsers);
  }, []);

  useEffect(() => {
    async function loadOrg() {
      const res = await axios.get('/api/org');
      setOrg(res.data);
    }
    loadOrg();
  }, []);

  return (
    <div>
      {org}
      {users.length}
    </div>
  );
}
