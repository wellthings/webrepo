import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculatePricing,
  evaluateSupplierUpload,
  evaluateProductListingQuota,
  validatePartnerOnboarding,
  maskPhoneNumber,
  buildPayUPayload,
} from './interagoodEngine';

test('calculatePricing computes subtotal, 18% GST, and total accurately', () => {
  const result = calculatePricing({
    unit: 'sqft',
    ratePerUnit: 120,
    quantity: 100,
    withMaterial: true,
  });

  assert.equal(result.subtotal, 12000);
  assert.equal(result.gstAmount, 2160);
  assert.equal(result.totalAmount, 14160);
  assert.equal(result.withMaterial, true);
  assert.equal(result.formattedTotal, '₹14,160');
});

test('evaluateSupplierUpload enforces max 3 images and max 3 videos, capped at 6 total', () => {
  // 1st image
  const step1 = evaluateSupplierUpload({ imagesUploaded: 0, videosUploaded: 0 }, 'image');
  assert.equal(step1.allowed, true);
  assert.equal(step1.remainingImages, 2);
  assert.equal(step1.remainingVideos, 3);
  assert.equal(step1.totalRemaining, 5);

  // 3rd image allowed
  const step2 = evaluateSupplierUpload({ imagesUploaded: 2, videosUploaded: 0 }, 'image');
  assert.equal(step2.allowed, true);
  assert.equal(step2.remainingImages, 0);

  // 4th image must fail
  const step3 = evaluateSupplierUpload({ imagesUploaded: 3, videosUploaded: 0 }, 'image');
  assert.equal(step3.allowed, false);
  assert.match(step3.reason || '', /Image upload limit reached/);

  // Can still upload 3 videos
  const step4 = evaluateSupplierUpload({ imagesUploaded: 3, videosUploaded: 2 }, 'video');
  assert.equal(step4.allowed, true);
  assert.equal(step4.remainingVideos, 0);

  // Once 3 images + 3 videos are uploaded (total 6), everything fails
  const step5 = evaluateSupplierUpload({ imagesUploaded: 3, videosUploaded: 3 }, 'image');
  assert.equal(step5.allowed, false);
  assert.match(step5.reason || '', /Daily quota reached/);
});

test('evaluateProductListingQuota enforces max 4 products per day', () => {
  const first = evaluateProductListingQuota(0);
  assert.equal(first.allowed, true);
  assert.equal(first.remaining, 3);

  const fourth = evaluateProductListingQuota(3);
  assert.equal(fourth.allowed, true);
  assert.equal(fourth.remaining, 0);

  const fifth = evaluateProductListingQuota(4);
  assert.equal(fifth.allowed, false);
  assert.match(fifth.reason || '', /max 4 products/i);
});

test('validatePartnerOnboarding enforces all 3 mandatory toggles', () => {
  // Missing tools
  const check1 = validatePartnerOnboarding(
    { hasTeam: true, hasTools: false, knowsWorkCompletely: true },
    'Ramesh Sharma',
    '9876543210'
  );
  assert.equal(check1.valid, false);
  assert.match(check1.errors.join(' '), /tools/i);

  // All 3 toggles true and valid name/phone
  const check2 = validatePartnerOnboarding(
    { hasTeam: true, hasTools: true, knowsWorkCompletely: true },
    'Ramesh Sharma',
    '9876543210'
  );
  assert.equal(check2.valid, true);
  assert.equal(check2.errors.length, 0);
});

test('maskPhoneNumber conceals middle digits for privacy', () => {
  const masked = maskPhoneNumber('9876543210');
  assert.equal(masked, '+91 98XXX-XX210');
});

test('buildPayUPayload constructs test/live endpoints and hash parameter string', () => {
  const payload = buildPayUPayload(
    { key: 'TEST_KEY', salt: 'TEST_SALT', mode: 'test' },
    {
      txnid: 'TXN1001',
      amount: 499,
      productinfo: 'Partner Subscription',
      firstname: 'Ateek',
      email: 'ateek@interagood.in',
      phone: '9876543210',
      surl: 'https://interagood.in/payment-success',
      furl: 'https://interagood.in/payment-failure',
    }
  );

  assert.equal(payload.isTestMode, true);
  assert.equal(payload.actionUrl, 'https://test.payu.in/_payment');
  assert.equal(payload.params.amount, '499.00');
  assert.equal(payload.params.txnid, 'TXN1001');
  assert.ok(payload.params.hashString.includes('TEST_SALT'));
});
