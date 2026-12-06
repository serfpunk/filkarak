import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ORDER_EXECUTION_DAYS,
  MS_PER_DAY,
  calculateDeadlineIso,
  getDeadlineStatus,
  canTransitionOrderStatus,
  canTransitionIdeaStatus,
  validateServiceInput,
  validateOrderInput,
  validateIdeaInput,
  validateCounterOfferInput,
  formatRub,
} from './domain';

test('calculateDeadlineIso adds exact 3 days (72h) from payment time', () => {
  const paidAt = '2026-12-01T10:00:00.000Z';
  const deadline = calculateDeadlineIso(paidAt);
  assert.equal(deadline, '2026-12-04T10:00:00.000Z');
  assert.equal(ORDER_EXECUTION_DAYS, 3);
});

test('getDeadlineStatus reports remaining days/hours, urgency under 24h, and overdue', () => {
  const paidAt = Date.parse('2026-12-01T10:00:00.000Z');
  const deadlineIso = calculateDeadlineIso(new Date(paidAt).toISOString());

  // 2 days, 5 hours remaining
  const twoDaysLeft = getDeadlineStatus(
    deadlineIso,
    'in_progress',
    paidAt + 19 * 60 * 60 * 1000
  );
  assert.equal(twoDaysLeft.isUrgent, false);
  assert.equal(twoDaysLeft.isOverdue, false);
  assert.match(twoDaysLeft.label, /Осталось 2д 5ч/);

  // 10 hours remaining -> urgent
  const urgentLeft = getDeadlineStatus(
    deadlineIso,
    'in_progress',
    paidAt + 62 * 60 * 60 * 1000
  );
  assert.equal(urgentLeft.isUrgent, true);
  assert.equal(urgentLeft.isOverdue, false);
  assert.match(urgentLeft.label, /Осталось 10ч/);

  // 3 hours past deadline -> overdue
  const overdue = getDeadlineStatus(
    deadlineIso,
    'in_progress',
    paidAt + 3 * MS_PER_DAY + 3 * 60 * 60 * 1000
  );
  assert.equal(overdue.isOverdue, true);
  assert.match(overdue.label, /Просрочено на 3 ч/);
});

test('order and idea state machines enforce valid transitions', () => {
  assert.equal(canTransitionOrderStatus('awaiting_payment', 'in_progress'), true);
  assert.equal(canTransitionOrderStatus('in_progress', 'completed'), true);
  assert.equal(canTransitionOrderStatus('completed', 'in_progress'), false);

  assert.equal(canTransitionIdeaStatus('pending', 'counter_offered'), true);
  assert.equal(canTransitionIdeaStatus('counter_offered', 'counter_accepted'), true);
  assert.equal(canTransitionIdeaStatus('counter_offered', 'counter_declined'), true);
  assert.equal(canTransitionIdeaStatus('counter_accepted', 'paid'), true);
  assert.equal(canTransitionIdeaStatus('rejected', 'approved'), false);
});

test('validators reject invalid inputs and accept valid inputs', () => {
  assert.equal(validateServiceInput({ title: 'ab', category: 'sign', description: 'short', priceRub: 50 }).ok, false);
  assert.equal(
    validateServiceInput({
      title: 'Сигна на полароиде',
      category: 'sign',
      description: 'Напишу ваш никнейм на снимке Polaroid в студии',
      priceRub: 1490,
    }).ok,
    true
  );

  assert.equal(validateOrderInput({ customInstructions: 'a', paymentMethod: 'bank_card' }).ok, false);
  assert.equal(validateOrderInput({ customInstructions: 'Напиши: Для Алекса!', paymentMethod: 'sbp' }).ok, true);

  assert.equal(validateIdeaInput({ title: 'Идея', description: 'Слишком коротко', proposedPriceRub: 100 }).ok, false);
  assert.equal(
    validateIdeaInput({
      title: 'Поздравить команду с релизом',
      description: 'Записать 40-секундное видео с нашим логотипом на фоне студии',
      proposedPriceRub: 2500,
    }).ok,
    true
  );

  assert.equal(validateCounterOfferInput({ counterPriceRub: 100 }).ok, false);
  assert.equal(
    validateCounterOfferInput({ counterPriceRub: 3200, authorComment: 'Сделаю с профессиональным светом' }).ok,
    true
  );
});

test('custom execution time is reflected in deadline', () => {
  assert.equal(calculateDeadlineIso('2026-12-01T10:00:00.000Z', 5), '2026-12-06T10:00:00.000Z');
  assert.equal(canTransitionIdeaStatus('approved', 'ordered'), true);
  assert.equal(formatRub(1490).replace(/\u00a0/g, ' '), '1 490 ₽');
});
