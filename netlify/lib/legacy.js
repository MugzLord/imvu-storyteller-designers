import { DEFAULT_BOARDS, validDate } from './policy.js';

const sampleNames = ['Pinkmas Princess', 'Scrooge Status', 'Candy Wonderland', 'Krampus Couture', 'Holiday Bound', 'Caroling', 'Tropical Holiday', 'Under the Mistletoe', 'Reflection', 'Manifest', 'Cosmic Countdown', 'Time Machine'];
const sampleDesigners = ['XxAngeliteX', 'Adhira', 'BellaQuinn', 'BellaQuinn', 'Adhira', '', 'Kris', 'Adhira', '', 'BellaQuinn', 'Claire', ''];
const sampleStates = ['Assigned', 'Provisional', 'Assigned', 'Provisional', 'Assigned', 'Available', 'Assigned', 'Submitted', 'Available', 'Assigned', 'Assigned', 'Available'];

function isUnchangedSample(row) {
  const position = sampleNames.indexOf(row.name);
  const week = 3 + Math.floor(position / 4);
  return position >= 0 && row.id === `t${String(position + 1).padStart(2, '0')}` && (!row.board || row.board === 'dtod') &&
    row.designer === sampleDesigners[position] && row.status === sampleStates[position] && row.week === week &&
    row.deadline === `2026-12-${String((week - 2) * 7).padStart(2, '0')}` &&
    Object.keys(row).every((key) => ['id', 'name', 'week', 'deadline', 'designer', 'status', 'board'].includes(key));
}

export function legacyRows(source, boards = DEFAULT_BOARDS) {
  return (source?.themes || []).filter((row) => row?.id && row.name && !isUnchangedSample(row)).map((row) => ({
    id: String(row.id), theme: row.name, board: row.board || 'dtod', module: boards.find((board) => board.id === (row.board || 'dtod'))?.name || 'DTOD',
    period: validDate(row.deadline) ? row.deadline.slice(0, 7) : new Date().toISOString().slice(0, 7), deadline: row.deadline || '',
    week: row.week || 1, category: row.category || '', description: row.description || '', guidelines: row.guidelines || '',
    designerId: '', designerName: row.designer || '', assigned: row.date || '', legacyStatus: row.status,
    status: row.designer ? (row.status === 'Submitted' ? 'Submitted' : 'In Progress') : 'Available', assets: [],
  }));
}
