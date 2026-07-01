import type { Customer, Offer } from "./types.js";
// Disponibles para tu solución:
import { products, productById } from "./data.js";
import { generatePitch } from "./pitch.js";
import { off } from "process";
import { compileFunction } from "vm";

/**
 * TODO (candidato): devolvé hasta 3 ofertas para este distribuidor.
 *
 * La lógica debería distinguir dos situaciones:
 *
 *  - Distribuidor que YA compra (tiene historial):
 *      · reposición de lo que reordena seguido,
 *      · cross-sell del portfolio que todavía no lleva (ej: compra Coca pero no Sprite),
 *      · upsell de volumen.
 *
 *  - Distribuidor nuevo o inactivo (historial vacío):
 *      · combo de entrada / bestsellers para que empiece a comprar.
 *
 * Para el mensaje de cada oferta usá generatePitch(product, customer, motivo).
 *
 * Devolvé como máximo 3 ofertas.
 */




const COMBO_INICIAL_SKUS = ["coca-225", "quilmes-1l", "lays-clasicas"];
export function recommend(customer: Customer): Offer[] {

  // Caso: Distribuidor nuevo o inactivo (sin historial)
  if (customer.historial.length === 0) {
    return COMBO_INICIAL_SKUS.map(sku => {
      const product = productById(sku);
      if (!product) return null;

      return {
        product,
        motivo: "entrada",
        mensaje: generatePitch(product, customer, "entrada")
      };
    }).filter((offer) => offer !== null);
  }

  // Caso: Distribuidor que YA compra (tiene historial)
  // 1. Calcular cuál es el producto más llevado (por suma de cajas)
  const skuCounts: Record<string, number> = {};
  for (const purchase of customer.historial) {
    skuCounts[purchase.sku] = (skuCounts[purchase.sku] || 0) + purchase.cajas;
  }

  console.log(skuCounts);

  let mostPurchasedSku: string | undefined;
  let maxCajas = 0;
  for (const sku in skuCounts) {
    if (skuCounts[sku] > maxCajas) {
      maxCajas = skuCounts[sku];
      mostPurchasedSku = sku;
    }
  }

  const offers: Offer[] = [];

  if (mostPurchasedSku) {
    const mostPurchasedProduct = productById(mostPurchasedSku);

    if (mostPurchasedProduct) {
      const purchasedSkus = new Set(customer.historial.map(p => p.sku));

      if (mostPurchasedProduct.complementos) {
        for (const compFamilia of mostPurchasedProduct.complementos) {
          let complementProduct = products.find(
            p => p.familia === compFamilia && !purchasedSkus.has(p.id)
          );

          if (!complementProduct) {
            complementProduct = products.find(p => p.familia === compFamilia);
          }

          if (complementProduct) {
            offers.push({
              product: complementProduct,
              motivo: "cross-sell",
              mensaje: generatePitch(complementProduct, customer, "cross-sell")
            });
          }
        }
      }


      if (offers.length < 3) {
        const mismaFamiliaProducts = products.filter(
          p => p.familia === mostPurchasedProduct.familia && p.id !== mostPurchasedProduct.id
        );

        for (const prodFamilia of mismaFamiliaProducts) {
          if (offers.length >= 3) break;

          const yaOfertado = offers.some(o => o.product.id === prodFamilia.id);

          if (!yaOfertado) {
            offers.push({
              product: prodFamilia,
              motivo: "cross-sell",
              mensaje: generatePitch(prodFamilia, customer, "cross-sell")
            });
          }
        }
      }
    }
  }

  return offers;
}
