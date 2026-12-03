const paymentCurrency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
export const formatPaise = (paise) => paymentCurrency.format((paise || 0) / 100);
