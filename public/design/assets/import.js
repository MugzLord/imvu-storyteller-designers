const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad = (value) => String(value).padStart(2, '0');

function valid(year, month, day) {
  const date = `${year}-${pad(month)}-${pad(day)}`;
  return Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date ? date : '';
}

function parseDeadline(text, year) {
  const discord = text.match(/<t:(\d{1,11})(?::[A-Za-z])?>/);
  if (discord) {
    const [date] = new Date(Number(discord[1]) * 1000).toISOString().split('T');
    return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '';
  }
  const iso = text.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (iso) return valid(iso[1], iso[2], iso[3]);
  const numeric = text.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/);
  if (numeric) return valid(numeric[3] || year, numeric[1], numeric[2]);
  const named = text.match(/\b([a-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?\b/i);
  const reversed = text.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+)\.?(?:,?\s+(\d{4}))?\b/i);
  const candidates = [named && [named[1], named[2], named[3]], reversed && [reversed[2], reversed[1], reversed[3]]].filter(Boolean);
  for (const [name, day, explicitYear] of candidates) {
    const month = MONTHS.findIndex((item) => name.toLowerCase() === item.toLowerCase() || name.toLowerCase() === item.slice(0, 3).toLowerCase()) + 1;
    if (month) return valid(explicitYear || year, month, day);
  }
  return '';
}

function parseShoppingGuide(source, period, board) {
  const rows = [];
  const errors = [];

  const reportingPeriod =
    /^(\d{4})-(0[1-9]|1[0-2])$/.exec(period);

  if (!reportingPeriod) {
    return {
      rows,
      errors: ['Select a valid reporting month and year.']
    };
  }

  const year = reportingPeriod[1];
  const themes = [];
  const guidelines = [];

  let section = '';
  let deadline = '';
  let collectingCreators = false;

  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim();

    if (!line || /^<@&\d+>$/.test(line)) continue;

    if (/Creative Direction/i.test(line)) {
      section = 'creative';
      continue;
    }

    if (/Featured Creators/i.test(line)) {
      section = 'creators';
      guidelines.push('\nFEATURED CREATORS');
      continue;
    }

    if (/Eligible Creators:/i.test(line)) {
      collectingCreators = true;
      guidelines.push('\nELIGIBLE CREATORS:');
      continue;
    }

    if (/\*\*.*Timeline.*\*\*/i.test(line)) {
      section = 'timeline';
      collectingCreators = false;
      guidelines.push('\nTIMELINE');
      continue;
    }

    const theme = line.match(
      /^[-+•]\s+\*\*(.+?):\*\*\s*(.+)$/
    );

    if (section === 'creative' && theme) {
      themes.push({
        theme: theme[1].trim(),
        description: theme[2].trim()
      });
      continue;
    }

    if (section === 'timeline') {
      if (/all Shopping Guides approved and submitted/i.test(line)
          && /^[-+•]/.test(line)) {
        deadline = parseDeadline(line, year);
      }
    }

    if (section || collectingCreators) {
      guidelines.push(
        line.replace(/\*\*/g, '')
      );
    }
  }

  if (!deadline) {
    errors.push(
      'No final Shopping Guide target deadline found.'
    );
  }

  if (!themes.length) {
    errors.push(
      'No Shopping Guide themes found under Creative Direction.'
    );
  }

  const sharedGuidelines = guidelines.join('\n');

  for (const item of themes) {
    rows.push({
      theme: item.theme,
      description: item.description,
      guidelines: sharedGuidelines,
      week: deadline
        ? Math.ceil(Number(deadline.slice(-2)) / 7)
        : 1,
      deadline,
      period,
      board
    });
  }

  if (rows.length > 100) {
    errors.push('Import up to 100 themes at once.');
  }

  return { rows, errors };
}

export function parseAnnouncement(source, period, board) {
   if (
    /Shopping Guides?/i.test(source) &&
    /Creative Direction/i.test(source)
  ) {
    return parseShoppingGuide(source, period, board);
  }
  const rows = [], errors = [];
  const reportingPeriod = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(period);
  if (!reportingPeriod) errors.push('Select a valid reporting month and year.');
  let week, deadline = '', current, field, groupRows = [], blankLines = 0;
  for (const [index, raw] of source.split(/\r?\n/).entries()) {
    const line = raw.trim().replace(/^(?:[>#]+\s*|[-+•]\s+)+/, '').replace(/\*\*|__|~~|`/g, '').replace(/^\*\s+/, '')
      .replace(/(^|[\s(])([*_])(\S(?:.*?\S)?)\2(?=$|[\s.,:;!?)])/g, '$1$3');
    const heading = line.replace(/^(?:(?:<a?:\w+:\d+>|:[\w+-]+:)|\P{L})+/u, '');
    const weekHeading = heading.match(/^Week\b(.*)$/i)?.[1];
    const weekNumber = weekHeading?.match(/^\s*#?\s*(\d+)\b/)?.[1];
    const deadlineLabel = /\b(?:Deadline|Due(?: Date)?)\s*:\s*(.*)$/i;
    const section = weekHeading !== undefined && (weekNumber || /^\s*(?:[|:—–-]|$)/.test(weekHeading) || deadlineLabel.test(weekHeading));
    const due = (section ? weekHeading : line).match(deadlineLabel);
    const theme = line.match(/^(?:\d+\.\s+)?Theme(?: Name)?\s*:\s*(.+)$/i);
    const part = line.match(/^(Description|Notes?|(?:Design )?Guidelines|Category)\s*:\s*(.*)$/i);
    if (section) {
      week = weekNumber ? Number(weekNumber) : undefined;
      deadline = ''; current = undefined; field = undefined; groupRows = []; blankLines = 0;
    }
    if (due && (section || /^\s*(?:Deadline|Due)/i.test(line))) {
      deadline = parseDeadline(due[1], reportingPeriod?.[1]);
      if (!deadline) errors.push(`Line ${index + 1}: unrecognised deadline “${due[1]}”.`);
      if (!section) groupRows.forEach((row) => { row.deadline = deadline; });
    } else if (theme) {
      if (!Number.isInteger(week) || week < 1 || week > 60) errors.push(`Line ${index + 1}: add a valid Week heading before this theme.`);
      current = { theme: theme[1].trim(), week, deadline, period, board, description: '', guidelines: '' };
      rows.push(current); groupRows.push(current); field = 'description'; blankLines = 0;
    } else if (part && current) {
      field = /^category$/i.test(part[1]) ? undefined : /notes?|guidelines/i.test(part[1]) ? 'guidelines' : part[1].toLowerCase();
      if (field) current[field] += `${current[field] ? '\n' : ''}${part[2].trim()}`;
      blankLines = 0;
    } else if (!section && current && field) {
      if (raw.trim()) {
        current[field] += `${current[field] ? '\n'.repeat(blankLines + 1) : ''}${raw.trim()}`;
        blankLines = 0;
      } else {
        blankLines += 1;
      }
    }
  }
  for (const row of rows) if (!row.deadline) errors.push(`${row.theme}: add a valid deadline for its week.`);
  if (!rows.length) errors.push('No themes found. Use a Week heading followed by Theme: lines.');
  if (rows.length > 100) errors.push('Import up to 100 themes at once.');
  return { rows, errors };
}
