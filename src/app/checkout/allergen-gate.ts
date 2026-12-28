/** Where the allergens are answered before an order review. It goes on to the review afterwards */
export const allergenGate = (proposalId: string) => `/me/allergens?next=${encodeURIComponent(`/checkout/${proposalId}`)}`;
