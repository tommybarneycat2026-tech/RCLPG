import { validationResult } from 'express-validator';
import { AppError } from './errorHandler.js';

// Readable labels for request fields, used when a validator has no custom message.
const FIELD_LABELS = {
  adminId: 'user',
  branchId: 'branch',
  originalBranchId: 'original branch',
  saleId: 'sale',
  creditId: 'payment record',
  customerId: 'customer',
  productId: 'product',
  utilityId: 'utility',
  utilitySaleId: 'utility sale',
  emptyTankProductId: 'empty tank',
  phoneNumber: 'phone number',
  provinceCode: 'province',
  municipalityCode: 'city / municipality',
  barangayCode: 'barangay',
  streetAddress: 'street address',
  weightClass: 'weight class',
  stockQuantity: 'stock quantity',
  regularRetail: 'regular retail price',
  wholesalePrice: 'wholesale price',
  initialPrice: 'initial price',
  originalPrice: 'original price',
  retailPrice: 'retail price',
  unitPrice: 'unit price',
  priceType: 'price type',
  paymentMethod: 'payment method',
  initialPayment: 'initial payment',
  lpgTankVariant: 'LPG tank variant',
  purchaseTank: 'purchase tank option',
  is_purchased_tank: 'purchase tank option',
  isTradeable: 'tradeable option',
  customerName: 'customer name',
  expenses: 'expense category',
};

function humanizeField(path = '') {
  const key = String(path).split('.').pop().replace(/\[\d+\]$/, '');
  if (FIELD_LABELS[key]) return FIELD_LABELS[key];
  // camelCase / snake_case -> words
  return key.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase() || 'value';
}

function friendlyMessage(error) {
  if (error.msg && error.msg !== 'Invalid value') return error.msg;
  const label = humanizeField(error.path);
  if (error.location === 'params') {
    return `This ${label} could not be found. Please refresh the page and try again`;
  }
  const isMissing = error.value === undefined || error.value === null || error.value === '';
  const text = isMissing
    ? `Please provide a valid ${label}`
    : `The ${label} you entered is not valid`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function validate(req, _res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const messages = [...new Set(errors.array().map(friendlyMessage))];
    return next(new AppError(messages.join('. '), 400));
  }
  next();
}

// Controllers are arrays of [...validators, handler]. Insert `validate` right
// before the final handler so validation errors stop the request before the
// handler runs (appending it after the handler never blocks anything).
export function withValidation(controller) {
  const steps = [...controller];
  const handler = steps.pop();
  return [...steps, validate, handler];
}
