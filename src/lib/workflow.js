import { randomUUID } from 'node:crypto';
import { activeAssets, AWAITING_SECOND, can, canCancel, canReview, canUpload, clean, DEFAULT_BOARDS, firstApproval, requireCondition, statusFor, validDate } from './policy.js';

export function themeFields(input, partial = false) {
  const fields = {};
  if (!partial || 'theme' in input) {
    fields.theme = clean(input.theme);
    requireCondition(fields.theme, 400, 'Enter a theme name.');
  }
  if (!partial || 'week' in input) {
    fields.week = Number(input.week);
    requireCondition(Number.isInteger(fields.week) && fields.week >= 1 && fields.week <= 60, 400, 'Enter a valid week (1–60).');
  }
  if ('deadline' in input) {
    requireCondition(input.deadline === '' || validDate(input.deadline), 400, 'Enter a valid deadline.');
    fields.deadline = input.deadline;
  }
  for (const key of ['description', 'guidelines']) {
    if (!partial || key in input) fields[key] = clean(input[key], 6000);
  }
  if (!partial || 'period' in input) {
    requireCondition(/^\d{4}-(0[1-9]|1[0-2])$/.test(input.period), 400, 'Enter a reporting month.');
    fields.period = input.period;
  }
  return fields;
}

export function newTheme(input, boards) {
  const board = boards.find((item) => item.id === input.board);
  requireCondition(board && ['dtod', 'shopping'].includes(board.id), 400, 'Select an activity.');
  return { ...themeFields(input), board: board.id, module: board.name, id: randomUUID(), deadline: input.deadline || '',
    designerId: '', designerName: '', assigned: '', status: 'Available', assets: [] };
}

function archive(image) {
  if (image.current) {
    image.versions.push({ ...image.current, reviewStatus: image.status });
    image.current = null;
  }
}

export function changeAssignment(user, row, input, directory, now = new Date().toISOString()) {
  const previous = structuredClone(row);
  const { action } = input;
  const asset = row.assets.find((image) => image.id === input.asset);
  let text, kind, deleted = false, recipients = [];
  
  requireCondition(
    row.status !== 'Completed' || action === 'reopen',
    409,
    'Reopen this completed assignment before making changes.'
  );

  switch (action) {
    case 'complete': {
      requireCondition(
        user.role === 'Admin',
        403,
        'Only administrators can complete assignments.'
      );

      requireCondition(
        row.designerId || row.designerName,
        400,
        'Assign a designer before completing this theme.'
      );

      const reason = clean(input.reason, 4000);

      requireCondition(
        reason,
        400,
        'Enter a completion remark.'
      );

      row.statusBeforeCompletion = row.status;
      row.status = 'Completed';
      row.completedAt = now;
      row.completionReason = reason;
      row.completedBy = user.id;

      text = 'marked the theme as completed';
      break;
    }

    case 'reopen': {
      requireCondition(
        user.role === 'Admin',
        403,
        'Only administrators can reopen assignments.'
      );

      requireCondition(
        row.status === 'Completed',
        409,
        'This assignment is not completed.'
      );

      row.status = row.statusBeforeCompletion || 'Approved';

      delete row.completedAt;
      delete row.completedBy;
      delete row.completionReason;
      delete row.statusBeforeCompletion;

      if (row.status === 'Approved') {
        row.approvedAt = now;
      }

      text = 'reopened the completed theme';
      break;
    }

    case 'claim':
      requireCondition(user.role !== 'Viewer', 403, 'Viewers cannot claim assignments.');
      requireCondition(row.status === 'Available' && !row.designerId && !row.designerName, 409, 'This assignment is no longer available.');
      Object.assign(row, { designerId: user.id, designerName: user.name, assigned: now.slice(0, 10), status: 'In Progress' });
      text = 'claimed the assignment'; kind = 'assignment'; recipients = [user.id];
      break;
    case 'cancel':
      requireCondition(canCancel(user, row), 403, 'This assignment is not eligible for cancellation.');
      row.assets.forEach(archive);
      Object.assign(row, { designerId: '', designerName: '', assigned: '', status: 'Available' });
      text = 'cancelled the assignment'; kind = 'assignment'; recipients = [user.id, ...directory.filter((person) => can(person, 'assign')).map((person) => person.id)];
      break;
    case 'assign': {
      requireCondition(can(user, 'assign'), 403, 'You cannot assign designers.');
      const designer = directory.find((person) => person.id === input.designerId);
      requireCondition(!input.designerId || (designer && designer.role !== 'Viewer'), 400, 'Select an eligible designer.');
      requireCondition(row.designerId !== (designer?.id || '') || Boolean(row.designerName && !row.designerId), 409, 'The assignment is unchanged.');
      row.assets.forEach(archive);
      Object.assign(row, { designerId: designer?.id || '', designerName: designer?.name || '', assigned: designer ? now.slice(0, 10) : '', status: designer ? 'In Progress' : 'Available' });
      text = designer ? `assigned ${designer.name}` : 'unassigned the designer'; kind = 'assignment'; recipients = [previous.designerId, row.designerId];
      break;
    }
    case 'edit': {
      requireCondition(can(user, 'edit') || can(user, 'deadline'), 403, 'You cannot edit this assignment.');
      const fields = themeFields(input, true);
      if ('board' in input && input.board !== row.board) {
        requireCondition(can(user, 'edit'), 403, 'You cannot change activities.');
        const board = DEFAULT_BOARDS.find((item) => item.id === input.board);
        requireCondition(board, 400, 'Select a supported activity.');
        requireCondition(!activeAssets(row).length, 409, 'Remove unapproved artwork before changing the activity.');
        Object.assign(fields, { board: board.id, module: board.name });
      }
      if (Object.keys(fields).some((key) => key !== 'deadline')) requireCondition(can(user, 'edit'), 403, 'You cannot edit theme details.');
      if ('deadline' in fields) requireCondition(can(user, 'deadline'), 403, 'You cannot change deadlines.');
      requireCondition(Object.keys(fields).some((key) => fields[key] !== row[key]), 409, 'The assignment is unchanged.');
      Object.assign(row, fields);
      text = 'updated theme details'; kind = 'assignment'; recipients = [row.designerId];
      break;
    }
    case 'delete':
      requireCondition(can(user, 'delete'), 403, 'You cannot delete themes.');
      text = 'deleted the theme'; kind = 'assignment'; recipients = [row.designerId]; deleted = true;
      break;
    case 'upload': {
      requireCondition(canUpload(user, row), 403, 'You cannot upload to this assignment.');
      const image = input.verifiedImage;
      requireCondition(image, 400, 'No validated artwork was provided.');
      if (input.asset) {
        requireCondition(asset?.current && asset.status !== 'Approved' && asset.current.id === input.expected, 409, 'The image changed. Reopen the assignment and try again.');
        requireCondition(asset.format === image.format, 400, 'A replacement must match the original image dimensions.');
      } else if (row.module === 'DTOD') {
        requireCondition(!activeAssets(row).length, 409, 'DTOD accepts one image. Use Replace image.');
      }
      const target = asset || { id: randomUUID(), format: image.format, current: null, versions: [], reviews: [] };
      archive(target);
      target.current = { ...image, userId: user.id, at: now };
      target.status = 'Draft';
      if (!asset) row.assets.push(target);
      row.status = statusFor(row);
      text = asset ? 'replaced an image' : 'uploaded an image';
      break;
    }
    case 'deleteImage':
      requireCondition(canUpload(user, row), 403, 'You cannot delete this image.');
      requireCondition(asset?.current && asset.status !== 'Approved' && asset.current.id === input.expected, 409, 'The image changed or is already approved.');
      archive(asset);
      row.status = statusFor(row);
      text = 'deleted an image';
      break;
    case 'submit': {
      requireCondition(canUpload(user, row), 403, 'You cannot submit for this assignment.');
      const drafts = activeAssets(row).filter((image) => image.status === 'Draft');
      requireCondition(drafts.length, 409, 'Upload a draft image before submitting.');
      drafts.forEach((image) => { image.status = 'Submitted'; });
      row.status = statusFor(row);
      text = 'submitted artwork for review'; kind = 'submission'; recipients = directory.filter((person) => canReview(person, row)).map((person) => person.id);
      break;
    }
    case 'review':
    case 'comment':
    case 'approveAll': {
      requireCondition(canReview(user, row), 403, 'You cannot review your own submissions or review without permission.');
      const batch = action === 'approveAll';
      const decision = batch ? 'Approved' : action === 'comment' ? 'Comment' : input.decision;
      requireCondition(['Approved', 'Revision Required', 'Rejected', 'Comment'].includes(decision), 400, 'Select a valid review decision.');
      const comment = clean(input.comment, 4000);
      requireCondition((decision === 'Approved' || Boolean(comment)), 400, 'A reviewer comment is required.');
      const requirement = batch ? 'final' : (input.requirement ?? 'final');
      requireCondition(['final', 'second'].includes(requirement), 400, 'Select a valid approval requirement.');
      const targets = batch ? activeAssets(row).filter((image) => image.status === 'Submitted') : [asset];
      requireCondition(!batch || row.module === 'Shopping Guide', 400, 'Bulk approval is only available for Shopping Guide.');
      requireCondition(targets.length && targets.every((image) => image?.current && image.current.userId !== user.id &&
        (batch || image.current.id === input.expected) && (decision === 'Comment' ? image.status !== 'Draft' :
          batch || (image.status === input.expectedStatus && ['Submitted', AWAITING_SECOND].includes(image.status)))), 409, 'The submission changed or is no longer eligible for review.');
      if (batch) {
        const expected = Array.isArray(input.images) ? new Set(input.images) : new Set();
        requireCondition(expected.size === targets.length && input.images.length === targets.length && targets.every((image) => expected.has(image.current.id)), 409, 'The pending images changed. Reopen and review them first.');
      }
      const secondStage = !batch && decision !== 'Comment' && asset.status === AWAITING_SECOND;
      if (secondStage) {
        const first = firstApproval(asset);
        requireCondition(first && first.actor !== user.id, 403, 'A different authorised reviewer must complete the second review.');
        requireCondition(requirement === 'final', 400, 'The second reviewer must make a final decision.');
      }
      const requestSecond = !secondStage && decision === 'Approved' && requirement === 'second';
      for (const image of targets) {
        if (decision !== 'Comment') image.status = requestSecond ? AWAITING_SECOND : decision;
        image.reviews.push({ actor: user.id, name: user.name, at: now, decision, comment, version: image.current.id,
          ...(decision === 'Approved' ? { requirement } : {}), ...(secondStage ? { stage: 'second' } : {}) });
      }
      row.status = statusFor(row);
      text = requestSecond ? 'recorded the first approval and requested a second approval' :
        { Approved: batch ? 'approved all pending first-review images' : secondStage ? 'gave final approval as the second reviewer' : 'approved an image',
          'Revision Required': 'requested a revision', Rejected: 'rejected an image', Comment: 'left a reviewer comment' }[decision];
      kind = requestSecond ? 'secondApproval' : { Approved: 'approval', 'Revision Required': 'revision', Rejected: 'rejection', Comment: 'comment' }[decision];
      recipients = requestSecond ? directory.filter((person) => person.id !== user.id && person.id !== asset.current.userId && canReview(person, row)).map((person) => person.id) : [row.designerId];
      break;
    }
    default: requireCondition(false, 400, 'Unknown assignment action.');
  }
      
    if (
      row.status === 'Approved' &&
      previous.status !== 'Approved'
    ) {
      row.approvedAt = now;
    }
  
    if (
      row.status !== 'Approved' &&
      row.status !== 'Completed'
    ) {
      delete row.approvedAt;
    }

  return { previous, row, text, kind, recipients: [...new Set(recipients.filter(Boolean))], deleted };
}
