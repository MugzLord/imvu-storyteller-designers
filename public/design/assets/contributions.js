

export const contributionColumns = [
  ['taken', 'Total Assignments'],
  ['creating', 'Creating'],
  ['review', 'In Review'],
  ['refining', 'Refining'],
  ['approved', 'Approved'],
  ['completed', 'Completed'],
];



const columnFor = {
  Assigned: 'taken',
  'In Progress': 'creating',
  Submitted: 'review',
  'Awaiting Second Approval': 'review',
  'Revision Required': 'refining',
  Approved: 'approved',
  Completed: 'completed',
};


function contributionFor(row) {
  if (row.status !== 'Partially Approved') {
    return columnFor[row.status];
  }

  const unresolved = (row.assets || []).filter(
    (asset) => asset.current && asset.status !== 'Approved'
  );

  if (
    row.pending ||
    unresolved.some((asset) => columnFor[asset.status] === 'review')
  ) return 'review';

  if (
    unresolved.some((asset) => asset.status === 'Revision Required')
  ) return 'refining';

  if (
    unresolved.some((asset) => asset.status === 'Draft')
  ) return 'creating';

  return undefined;
}

export function contributions(rows, period, designerId) {
  const byDesigner = new Map();
  const contributors = new Set();
  const seen = new Set();

  const totals = Object.fromEntries(
    contributionColumns.map(([key]) => [key, 0])
  );

  for (const row of rows) {
    if (
      row.period !== period ||
      !['dtod', 'shopping'].includes(row.board) ||
      seen.has(row.id) ||
      (designerId && row.designerId !== designerId) ||
      !(row.designerId || row.designerName)
    ) continue;

    const column = contributionFor(row);

 
    seen.add(row.id);

    const identity =
      row.designerId || `legacy:${row.designerName}`;

    if (!byDesigner.has(identity)) {
      byDesigner.set(identity, {
        name: row.designerName,
        counts: Object.fromEntries(
          contributionColumns.map(([key]) => [key, 0])
        ),
      });
    }

    const entry = byDesigner.get(identity);

    entry.counts.taken += 1;
    totals.taken += 1;

    if (column && column !== 'taken') {
      entry.counts[column] += 1;
      totals[column] += 1;
    }

    contributors.add(identity);
  }

  return {
    people: [...byDesigner.values()].sort(
      (left, right) =>
        (left.name || '').localeCompare(right.name || '')
    ),
    totals,
    contributors: contributors.size,
  };
}
