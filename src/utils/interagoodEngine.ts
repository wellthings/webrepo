/**
 * Interagood Core Calculation & Multi-Role Ecosystem Engine
 * Pure logic for dimension calculations, daily quotas, role validation & PayU checkout.
 */

export type MeasurementUnit = 
  | 'sqft' 
  | 'rft' 
  | 'feet' 
  | 'inches' 
  | 'meter' 
  | 'pieces' 
  | 'liters' 
  | 'bundles';

export interface CalculationInput {
  unit: MeasurementUnit;
  ratePerUnit: number;
  quantity: number;
  withMaterial?: boolean;
}

export interface CalculationResult {
  unit: MeasurementUnit;
  ratePerUnit: number;
  quantity: number;
  subtotal: number;
  gstAmount: number; // 18% GST standard
  totalAmount: number;
  formattedTotal: string;
  withMaterial: boolean;
}

/**
 * Calculates item pricing based on measurement type and rate.
 */
export function calculatePricing(input: CalculationInput): CalculationResult {
  const rate = Math.max(0, Number(input.ratePerUnit) || 0);
  const qty = Math.max(0, Number(input.quantity) || 0);
  const subtotal = Math.round(rate * qty * 100) / 100;
  const gstAmount = Math.round(subtotal * 0.18 * 100) / 100;
  const totalAmount = Math.round((subtotal + gstAmount) * 100) / 100;

  return {
    unit: input.unit,
    ratePerUnit: rate,
    quantity: qty,
    subtotal,
    gstAmount,
    totalAmount,
    formattedTotal: '₹' + totalAmount.toLocaleString('en-IN'),
    withMaterial: !!input.withMaterial,
  };
}

/**
 * Daily Sample Upload Quota (Max 6 per day: max 3 images, max 3 videos)
 */
export interface UploadQuotaState {
  imagesUploaded: number;
  videosUploaded: number;
}

export interface UploadQuotaResult {
  allowed: boolean;
  reason?: string;
  remainingImages: number;
  remainingVideos: number;
  totalRemaining: number;
}

export function evaluateSupplierUpload(
  current: UploadQuotaState,
  newUploadType: 'image' | 'video'
): UploadQuotaResult {
  const totalCurrent = current.imagesUploaded + current.videosUploaded;
  const MAX_TOTAL = 6;
  const MAX_IMAGES = 3;
  const MAX_VIDEOS = 3;

  if (totalCurrent >= MAX_TOTAL) {
    return {
      allowed: false,
      reason: 'Daily quota reached: maximum 6 samples (3 images, 3 videos) per day allowed.',
      remainingImages: Math.max(0, MAX_IMAGES - current.imagesUploaded),
      remainingVideos: Math.max(0, MAX_VIDEOS - current.videosUploaded),
      totalRemaining: 0,
    };
  }

  if (newUploadType === 'image') {
    if (current.imagesUploaded >= MAX_IMAGES) {
      return {
        allowed: false,
        reason: 'Image upload limit reached: max 3 images allowed per day.',
        remainingImages: 0,
        remainingVideos: Math.max(0, MAX_VIDEOS - current.videosUploaded),
        totalRemaining: Math.max(0, MAX_TOTAL - totalCurrent),
      };
    }
  } else if (newUploadType === 'video') {
    if (current.videosUploaded >= MAX_VIDEOS) {
      return {
        allowed: false,
        reason: 'Video upload limit reached: max 3 videos allowed per day.',
        remainingImages: Math.max(0, MAX_IMAGES - current.imagesUploaded),
        remainingVideos: 0,
        totalRemaining: Math.max(0, MAX_TOTAL - totalCurrent),
      };
    }
  }

  const nextImages = newUploadType === 'image' ? current.imagesUploaded + 1 : current.imagesUploaded;
  const nextVideos = newUploadType === 'video' ? current.videosUploaded + 1 : current.videosUploaded;

  return {
    allowed: true,
    remainingImages: MAX_IMAGES - nextImages,
    remainingVideos: MAX_VIDEOS - nextVideos,
    totalRemaining: MAX_TOTAL - (nextImages + nextVideos),
  };
}

/**
 * Daily Product Listing Quota (Max 4 per day across Partner, Architect, Supplier)
 */
export function evaluateProductListingQuota(productsToday: number): { allowed: boolean; remaining: number; reason?: string } {
  const MAX_PRODUCTS = 4;
  const used = Math.max(0, Number(productsToday) || 0);
  if (used >= MAX_PRODUCTS) {
    return {
      allowed: false,
      remaining: 0,
      reason: 'Daily product listing limit reached: max 4 products per day allowed.',
    };
  }
  return {
    allowed: true,
    remaining: MAX_PRODUCTS - (used + 1),
  };
}

/**
 * Partner Onboarding Mandatory 3-Toggle Validation
 */
export interface PartnerToggles {
  hasTeam: boolean;
  hasTools: boolean;
  knowsWorkCompletely: boolean;
}

export function validatePartnerOnboarding(toggles: PartnerToggles, fullName: string, phone: string): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!fullName || fullName.trim().length < 2) {
    errors.push('Full Name (as per Aadhaar) is required.');
  }
  if (!phone || !/^[6-9]\d{9}$/.test(phone.replace(/\D/g, ''))) {
    errors.push('A valid 10-digit Indian mobile number is required.');
  }
  if (!toggles.hasTeam) {
    errors.push('Confirmation of a working team is mandatory.');
  }
  if (!toggles.hasTools) {
    errors.push('Confirmation of personal tools/toolbox is mandatory.');
  }
  if (!toggles.knowsWorkCompletely) {
    errors.push('Complete knowledge of work, pricing and calculations is mandatory.');
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Phone Number Masking for Privacy
 * Example: '9876543210' -> '+91 98XXX-XX210'
 */
export function maskPhoneNumber(phone: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 10) return phone;
  const last10 = digits.slice(-10);
  return `+91 ${last10.slice(0, 2)}XXX-XX${last10.slice(-3)}`;
}

/**
 * PayU Payment Gateway Modular Hook & Payload Generator
 */
export interface PayUConfig {
  key: string; // Merchant Key
  salt: string; // Merchant Salt
  mode: 'test' | 'live';
}

export interface PayUPaymentRequest {
  txnid: string;
  amount: number;
  productinfo: string;
  firstname: string;
  email: string;
  phone: string;
  surl: string; // Success URL
  furl: string; // Failure URL
}

export function buildPayUPayload(config: PayUConfig, request: PayUPaymentRequest) {
  const isTest = config.mode === 'test' || !config.key || config.key === 'PLACEHOLDER_KEY';
  const actionUrl = isTest 
    ? 'https://test.payu.in/_payment' 
    : 'https://secure.payu.in/_payment';

  // String format for hash: key|txnid|amount|productinfo|firstname|email|udf1|udf2|udf3|udf4|udf5||||||salt
  const hashString = `${config.key || 'TEST_KEY'}|${request.txnid}|${request.amount.toFixed(2)}|${request.productinfo}|${request.firstname}|${request.email}|||||||||||${config.salt || 'TEST_SALT'}`;

  return {
    actionUrl,
    isTestMode: isTest,
    params: {
      key: config.key || 'TEST_KEY',
      txnid: request.txnid,
      amount: request.amount.toFixed(2),
      productinfo: request.productinfo,
      firstname: request.firstname,
      email: request.email,
      phone: request.phone,
      surl: request.surl,
      furl: request.furl,
      hashString,
    },
  };
}
