export type CartItem = {
  id: number;
  name: string;
  price: number;
  image: string;
  qty: number;
};

export function getCart(): CartItem[] {
  try {
    const raw = localStorage.getItem("cart");
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // Cart contents are untrusted (localStorage): keep only sane items.
    // Prices shown here are display-only; the server recomputes totals.
    return parsed
      .filter(
        (i) =>
          i &&
          Number.isFinite(i.id) &&
          typeof i.name === "string" &&
          Number.isFinite(i.price) &&
          i.price >= 0 &&
          Number.isFinite(i.qty) &&
          i.qty >= 1,
      )
      .map((i) => ({
        id: Number(i.id),
        name: String(i.name).slice(0, 200),
        price: Number(i.price),
        image: typeof i.image === "string" ? i.image : "",
        qty: Math.min(99, Math.floor(i.qty)),
      }));
  } catch {
    return [];
  }
}

export function saveCart(cart: CartItem[]) {
  localStorage.setItem("cart", JSON.stringify(cart));
}

export function addToCart(item: CartItem) {
  const cart = getCart();
  const found = cart.find((p) => p.id === item.id);

  if (found) {
    found.qty += 1;
  } else {
    cart.push(item);
  }

  saveCart(cart);
}

export function removeFromCart(id: number) {
  const cart = getCart().filter((p) => p.id !== id);
  saveCart(cart);
}

export function clearCart() {
  localStorage.removeItem("cart");
}
