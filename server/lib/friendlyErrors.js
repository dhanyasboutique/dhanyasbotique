// Plain-language validation messages: "Amount is too high. The most you can enter is ₹10,00,000." instead of
// "Number must be less than or equal to 100000000". Messages written on a schema itself still win over these.
import { z } from 'zod';

const LABELS = {
  title: 'Name', amount: 'Amount', price: 'Price', cost: 'Cost price', compareAt: 'MRP', deposit: 'Deposit amount', discountValue: 'Discount', minOrder: 'Minimum order',
  deliveryFee: 'Delivery charge', fee: 'Delivery charge', cashTendered: 'Cash received', qty: 'Quantity', stock: 'Stock', taxRate: 'GST %', gstRate: 'GST %', lowAlert: 'Low stock alert',
  customerName: 'Customer name', customerPhone: 'Mobile number', phone: 'Mobile number', customerAddress: 'Address', customerDob: 'Date of birth', deliveryDate: 'Due date', billDate: 'Bill date',
  expiresOn: 'Expiry date', couponCode: 'Coupon code', code: 'Code', sku: 'SKU', gstin: 'GSTIN', paymentMode: 'Payment mode', depositMode: 'Deposit payment mode', items: 'Items',
  cash: 'Cash amount', upi: 'GPay / UPI amount', card: 'Card amount', email: 'Email', password: 'Password',
};
// these are stored in paise, so a limit is shown to people in rupees
const MONEY = new Set(['amount', 'price', 'cost', 'compareAt', 'deposit', 'minOrder', 'deliveryFee', 'fee', 'cashTendered', 'cash', 'upi', 'card', 'total', 'subtotal']);
const MONEY_MAX = 100_000_000; // the limit every paise field uses (₹10,00,000)

const num = n => Number(n).toLocaleString('en-IN');
const keyOf = path => [...path].reverse().find(p => typeof p === 'string') || '';
const labelOf = key => {
  if (!key) return 'This value';
  if (LABELS[key]) return LABELS[key];
  const words = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase();
  return words[0].toUpperCase() + words.slice(1);
};

export function friendlyMessage(issue) {
  const key = keyOf(issue.path), label = labelOf(key);
  const C = z.ZodIssueCode;
  if (issue.code === C.too_big) {
    if (issue.type === 'number') {
      const money = MONEY.has(key) || (key === 'discountValue' && Number(issue.maximum) === MONEY_MAX);
      return `${label} is too high. The most you can enter is ${money ? '₹' + num(Number(issue.maximum) / 100) : num(issue.maximum)}.`;
    }
    if (issue.type === 'string') return `${label} is too long. Please keep it within ${num(issue.maximum)} characters.`;
    if (issue.type === 'array') return `${label}: you can add up to ${num(issue.maximum)} at a time.`;
  }
  if (issue.code === C.too_small) {
    if (issue.type === 'number') {
      const min = Number(issue.minimum);
      if (min === 0 && issue.inclusive) return `${label} cannot be less than 0.`;
      if (MONEY.has(key) || key === 'discountValue') return min <= 1 ? `${label} must be more than 0.` : `${label} must be at least ₹${num(min / 100)}.`;
      return min === 0 ? `${label} must be more than 0.` : `${label} must be at least ${num(min)}.`;
    }
    if (issue.type === 'string') return Number(issue.minimum) <= 1 ? `Please fill in: ${label}.` : `${label} must have at least ${num(issue.minimum)} characters.`;
    if (issue.type === 'array') return `${label}: please add at least ${num(issue.minimum)}.`;
  }
  if (issue.code === C.invalid_type) {
    if (issue.expected === 'integer') return `${label} must be a whole number.`;
    return ['undefined', 'null', 'nan'].includes(issue.received) ? `Please fill in: ${label}.` : `Please check this and try again: ${label}.`;
  }
  if (issue.code === C.invalid_enum_value || issue.code === C.invalid_literal) return `Please choose one of the options for: ${label}.`;
  if (issue.code === C.invalid_string && issue.validation === 'email') return 'Please enter a valid email address.';
  return `Please check this and try again: ${label}.`;
}

z.setErrorMap(issue => ({ message: friendlyMessage(issue) }));
