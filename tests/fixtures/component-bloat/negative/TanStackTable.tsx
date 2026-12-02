import { useMemo } from 'react';

export function TanStackColumnsTable({ items }: { items: Array<Record<string, string>> }) {
  const columns = useMemo(
    () => [
      { accessorKey: 'id', header: 'ID' },
      { accessorKey: 'name', header: 'Name' },
      { accessorKey: 'email', header: 'Email' },
      { accessorKey: 'role', header: 'Role' },
      { accessorKey: 'status', header: 'Status' },
      { accessorKey: 'team', header: 'Team' },
      { accessorKey: 'region', header: 'Region' },
      { accessorKey: 'tier', header: 'Tier' },
      { accessorKey: 'createdAt', header: 'Created' },
      { accessorKey: 'updatedAt', header: 'Updated' },
      { accessorKey: 'lastLogin', header: 'Last Login' },
      { accessorKey: 'owner', header: 'Owner' },
      { accessorKey: 'billing', header: 'Billing' },
      { accessorKey: 'quota', header: 'Quota' },
      { accessorKey: 'notes', header: 'Notes' },
      { accessorKey: 'tag1', header: 'Tag 1' },
      { accessorKey: 'tag2', header: 'Tag 2' },
      { accessorKey: 'tag3', header: 'Tag 3' },
      { accessorKey: 'tag4', header: 'Tag 4' },
      { accessorKey: 'tag5', header: 'Tag 5' },
      { accessorKey: 'tag6', header: 'Tag 6' },
      { accessorKey: 'tag7', header: 'Tag 7' },
      { accessorKey: 'tag8', header: 'Tag 8' },
      { accessorKey: 'tag9', header: 'Tag 9' },
      { accessorKey: 'tag10', header: 'Tag 10' },
      { accessorKey: 'tag11', header: 'Tag 11' },
      { accessorKey: 'tag12', header: 'Tag 12' },
      { accessorKey: 'tag13', header: 'Tag 13' },
      { accessorKey: 'tag14', header: 'Tag 14' },
      { accessorKey: 'tag15', header: 'Tag 15' },
      { accessorKey: 'tag16', header: 'Tag 16' },
      { accessorKey: 'tag17', header: 'Tag 17' },
      { accessorKey: 'tag18', header: 'Tag 18' },
      { accessorKey: 'tag19', header: 'Tag 19' },
      { accessorKey: 'tag20', header: 'Tag 20' },
    ],
    []
  );

  return (
    <div>
      {items.length > 0 ? <span>{columns.length}</span> : null}
    </div>
  );
}
