import type { Customer, Offer, Product } from "./types.js";
// Disponibles para tu solución:
import { products, productById } from "./data.js";
import { generatePitch } from "./pitch.js";
import { ModelGemma } from "./config/model.openai.js";

const aiModel = new ModelGemma({});

/**
 * Encuentra dinámicamente el producto de la familia más grande y sus complementos.
 */
function getDynamicInitialProducts(): Product[] {
  const familyCounts: Record<string, number> = {};

  // 1. Contar cuántos productos hay por cada familia
  for (const prod of products) {
    if (prod.familia) {
      familyCounts[prod.familia] = (familyCounts[prod.familia] || 0) + 1;
    }
  }

  // 2. Encontrar la familia con mayor cantidad de productos
  let mainFamily: string | null = null;
  let maxCount = 0;

  for (const familia in familyCounts) {
    if (familyCounts[familia] > maxCount) {
      maxCount = familyCounts[familia];
      mainFamily = familia;
    }
  }

  const initialProducts: Product[] = [];
  if (!mainFamily) return products.slice(0, 3); // Guardrail: por si no hay familias

  // 3. Tomar el primer producto de esa familia principal
  const baseProduct = products.find((p) => p.familia === mainFamily);
  if (baseProduct) {
    initialProducts.push(baseProduct);

    // 4. Buscar sus complementos dentro del catálogo global
    if (baseProduct.complementos) {
      for (const compFamilia of baseProduct.complementos) {
        if (initialProducts.length >= 3) break;

        const compProduct = products.find((p) => p.familia === compFamilia);
        if (compProduct) {
          initialProducts.push(compProduct);
        }
      }
    }
  }

  // 5. Guardrail final: Si no llegó a 3 productos con los complementos, rellenar con los que queden
  if (initialProducts.length < 3) {
    for (const prod of products) {
      if (initialProducts.length >= 3) break;
      if (!initialProducts.some((p) => p.id === prod.id)) {
        initialProducts.push(prod);
      }
    }
  }

  return initialProducts;
}

export async function recommend(customer: Customer): Promise<Offer[]> {
  // --- CASO 1: Distribuidor NUEVO o INACTIVO (Historial vacío) ---
  if (!customer.historial || customer.historial.length === 0) {
    const startProducts = getDynamicInitialProducts();

    const offerPromises = startProducts.map(async (product) => {
      const mensaje = await generatePitch(product, customer, "entrada", aiModel);
      return { product, motivo: "entrada", mensaje };
    });

    const offers = await Promise.all(offerPromises);
    return offers.filter((o): o is Offer => o !== null);
  }

  // --- CASO 2: Distribuidor ACTIVO (Con historial) ---
  const offers: Offer[] = [];
  const purchasedSkus = new Set(customer.historial.map((h) => h.sku));

  // REPOSICIÓN / UPSELL: Conseguimos el producto más comprado históricamente
  const favoriteProduct = getMostPurchasedProduct(customer);

  if (favoriteProduct) {
    // A. UPSELL de volumen
    const upsellMensaje = await generatePitch(favoriteProduct, customer, "upsell", aiModel);
    offers.push({
      product: favoriteProduct,
      motivo: "upsell",
      mensaje: upsellMensaje,
    });

    // B. CROSS-SELL: Complementos directos que todavía NO compre
    if (favoriteProduct.complementos) {
      for (const compFamilia of favoriteProduct.complementos) {
        if (offers.length >= 3) break;

        const crossProduct = products.find(
          (p) => p.familia === compFamilia && !purchasedSkus.has(p.id)
        );

        if (crossProduct) {
          const mensaje = await generatePitch(crossProduct, customer, "cross-sell", aiModel);
          offers.push({ product: crossProduct, motivo: "cross-sell", mensaje });
        }
      }
    }
  }

  // C. REPOSICIÓN GENERAL: Si aún queda lugar, sugerimos reponer lo último que compró
  if (offers.length < 3) {
    const recentSkus = Array.from(purchasedSkus).slice(-3);

    for (const sku of recentSkus) {
      if (offers.length >= 3) break;
      if (offers.some((o) => o.product.id === sku)) continue;

      const product = productById(sku);
      if (product) {
        const mensaje = await generatePitch(product, customer, "reposicion", aiModel);
        offers.push({ product, motivo: "reposicion", mensaje });
      }
    }
  }

  // D. CROSS-SELL GENÉRICO: Back-up por si sigue habiendo huecos
  if (offers.length < 3 && favoriteProduct) {
    const sameFamilyProducts = products.filter(
      (p) => p.familia === favoriteProduct.familia && p.id !== favoriteProduct.id
    );

    for (const prod of sameFamilyProducts) {
      if (offers.length >= 3) break;
      if (offers.some((o) => o.product.id === prod.id)) continue;

      const mensaje = await generatePitch(prod, customer, "cross-sell", aiModel);
      offers.push({ product: prod, motivo: "cross-sell", mensaje });
    }
  }

  return offers.slice(0, 3);
}

/**
 * Helper para calcular el producto con mayor volumen de cajas compradas
 */
function getMostPurchasedProduct(customer: Customer) {
  const skuCounts: Record<string, number> = {};

  for (const purchase of customer.historial) {
    skuCounts[purchase.sku] = (skuCounts[purchase.sku] || 0) + purchase.cajas;
  }

  let mostPurchasedSku: string | null = null;
  let maxCajas = 0;

  for (const sku in skuCounts) {
    if (skuCounts[sku] > maxCajas) {
      maxCajas = skuCounts[sku];
      mostPurchasedSku = sku;
    }
  }

  return mostPurchasedSku ? productById(mostPurchasedSku) : null;
}