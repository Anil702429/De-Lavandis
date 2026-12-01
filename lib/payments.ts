// How customers pay at the salon. The database accepts exactly these methods.
export const PAYMENT_METHODS = {
  cash: "Cash",
  fonepay: "Fonepay",
  esewa: "eSewa",
  khalti: "Khalti",
  card: "Card",
  bank: "Bank transfer",
} as const;

export type PaymentMethod = keyof typeof PAYMENT_METHODS;
