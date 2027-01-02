/** What the app keeps of a price, for orders and for resales. The delivery fee goes to the shop in full */
// ponytail: one rate for every shop. Move it to settings when shops have their own
export const FEE_RATE = 0.1;
export const feeOf = (price: number) => Math.floor(price * FEE_RATE);
/** What the person who lets go of a dish gets as credit */
export const creditOf = (price: number) => price - feeOf(price);
