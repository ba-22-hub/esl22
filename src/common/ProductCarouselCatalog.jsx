// =============================================================================
// HISTORIQUE DES MODIFICATIONS
// =============================================================================
//
// Date          Auteur        Description
// ----------    ----------    -------------------------------------------------
// 2026-12-14    Louvel       #121 : produits avec variantes. Les variantes d'un
//                            même modèle (product_group) forment une seule
//                            carte « à partir de X € » ; sa fenêtre propose un
//                            choix par option (taille, couleur, flux…), les
//                            valeurs épuisées sont barrées, et c'est la
//                            variante choisie qui va au panier (inchangé).
// 2026-12-16    Louvel       #121 : limite par commande du modèle entier
//                            (product_group.max_order), toutes variantes
//                            confondues, en plus de celle de chaque variante.
//
// =============================================================================
import "slick-carousel/slick/slick.css";
import "slick-carousel/slick/slick-theme.css";
import { useState, useEffect, useMemo } from "react";
import { useCart } from "../context/CartContext.jsx";
import Slider from "react-slick";
import { supabase } from "../lib/supabaseClient";
import { useAuthor } from "../context/AuthorContext";

import roundLogo from "../assets/esl22/logo_couleur_epi.png";
import { displayNotification } from "../lib/displayNotification.jsx";
import { groupProducts, findVariant, isValueAvailable, variantLabel, groupQuantityInCart, groupLimitMessage } from "../lib/variants.js";

// « 3 tailles · 2 couleurs · 3 flux »
function optionsSummary(options) {
  return options
    .map((o) => {
      const n = o.values.length;
      const word = o.name.toLowerCase();
      return `${n} ${n > 1 && !/[sxz]$/.test(word) ? word + "s" : word}`;
    })
    .join(" · ");
}

const euro = (v) => `${Number(v).toFixed(2).replace(/\.00$/, "")}€`;

function SampleNextArrow(props) {
  const { className, style, onClick } = props;
  return (
    <div
      className={className}
      style={{
        ...style,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#FF8200",
        borderRadius: "50%",
        width: "40px",
        height: "40px",
        zIndex: 10
      }}
      onClick={onClick}
    />
  );
}

function SamplePrevArrow(props) {
  const { className, style, onClick } = props;
  return (
    <div
      className={className}
      style={{
        ...style,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#FF8200",
        borderRadius: "50%",
        width: "40px",
        height: "40px",
        zIndex: 10
      }}
      onClick={onClick}
    />
  );
}

function ProductCarousel({ data }) {
  const { user } = useAuthor();
  const { cart, setCart, isLoaded, availableStock } = useCart();

  const [stockIncertainThreshold, setStockIncertainThreshold] = useState(3);
  const [selectedProduct, setSelectedProduct] = useState(null);

  // #121 : modèles des produits à variantes présents dans la liste
  const [groupsById, setGroupsById] = useState({});
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [selection, setSelection] = useState({});

  const groupIds = useMemo(
    () => [...new Set((data || []).map((p) => p.group_id).filter(Boolean))].sort().join(","),
    [data]
  );

  useEffect(() => {
    if (!groupIds) return;
    const fetchGroups = async () => {
      const { data: groups, error } = await supabase
        .from("product_group")
        .select("id, name, description, category, image_name, options, max_order")
        .in("id", groupIds.split(","));
      // En cas d'échec, groupProducts déduit noms et options des variantes.
      if (error || !groups) return;
      setGroupsById(Object.fromEntries(groups.map((g) => [g.id, g])));
    };
    fetchGroups();
  }, [groupIds]);

  const items = useMemo(() => groupProducts(data || [], groupsById), [data, groupsById]);

  const openGroup = (group) => {
    setSelection({});
    setSelectedGroup(group);
  };


  // Charger le threshold
  useEffect(() => {
    const fetchStockIncertainThreshold = async () => {
      const { data, error } = await supabase
        .from("constants")
        .select("value")
        .eq("name", "stockIncertainThreshold")
        .maybeSingle();

      if (!error && data) {
        setStockIncertainThreshold(data.value);
      }
    };

    fetchStockIncertainThreshold();
  }, []);

  const settings = {
    infinite: false,
    speed: 500,
    variableWidth: true,
    slidesToScroll: 1,
    responsive: [
      { breakpoint: 1024, settings: { slidesToShow: 2 } },
      { breakpoint: 640, settings: { slidesToShow: 1 } },
    ],
    nextArrow: <SampleNextArrow />,
    prevArrow: <SamplePrevArrow />,
  };

  // 🔧 DisplayButtons au niveau ProductCarousel (accessible partout)
  function DisplayButtons({ product }) {
    if (!user || !isLoaded) return null;

    const productId = product.id.toString();
    const productInCart = cart?.content?.[productId] || 0;

    const AddToCart = () => {
      // Produit à variantes (#121) : limite du modèle, toutes variantes confondues.
      if (product.group_id) {
        const group = groupsById[product.group_id];
        if (group?.max_order &&
            groupQuantityInCart(cart?.content, data || [], product.group_id) >= group.max_order) {
          const msg = groupLimitMessage(group.name, group.max_order);
          displayNotification(msg.title, msg.text, "danger");
          return;
        }
      }

      if (availableStock(product) >= productInCart + 1) {
        if (productInCart < product.max_order) {
          setCart(prev => ({
            ...prev,
            content: {
              ...prev.content,
              [productId]: productInCart + 1
            }
          }));
        } else {
          displayNotification(
            "Quantité de " + product.name + " maximale atteinte",
            "Vous ne pouvez pas commander plus de " + product.max_order + " rations de " + product.name + " à la fois.",
            "danger"
          );
        }
      } else {
        displayNotification(
          "Stock de " + product.name + " insuffisant",
          "",
          "danger"
        );
      }
    };

    const RemoveFromCart = () => {
      if (!cart?.content?.[productId]) return;

      if (productInCart <= 1) {
        const newCart = {
          ...cart,
          content: { ...cart.content }
        };
        delete newCart.content[productId];

        setCart(newCart);
      } else {
        setCart(prev => ({
          ...prev,
          content: {
            ...prev.content,
            [productId]: productInCart - 1
          }
        }));
      }
    };

    if (productInCart > 0) {
      return (
        <div className="flex items-center gap-2">
          {productInCart === 1 ? (
            <button
              onClick={RemoveFromCart}
              className="w-8 h-8 bg-[#FF8200] hover:bg-[#ff9800] text-white rounded-full flex items-center justify-center transition-all shadow-md"
            >
              <svg viewBox="0 0 32 32" fill="currentColor" className="h-4 w-4">
                <path d="M13.5 6.5V7h5v-.5a2.5 2.5 0 0 0-5 0Zm-2 .5v-.5a4.5 4.5 0 1 1 9 0V7H28a1 1 0 1 1 0 2h-1.508L24.6 25.568A5 5 0 0 1 19.63 30h-7.26a5 5 0 0 1-4.97-4.432L5.508 9H4a1 1 0 0 1 0-2h7.5Zm2.5 6.5a1 1 0 1 0-2 0v10a1 1 0 1 0 2 0v-10Zm5-1a1 1 0 0 0-1 1v10a1 1 0 1 0 2 0v-10a1 1 0 0 0-1-1Z" />
              </svg>
            </button>
          ) : (
            <button
              onClick={RemoveFromCart}
              className="w-8 h-8 bg-[#FF8200] hover:bg-[#ff9800] text-white rounded-full font-bold flex items-center justify-center transition-all shadow-md"
            >
              −
            </button>
          )}
          <span className="text-[#3435FF] text-xl font-bold min-w-[2rem] text-center">
            {productInCart}
          </span>
          <button
            onClick={AddToCart}
            className="w-8 h-8 bg-[#3435FF] hover:bg-[#5253ff] text-white rounded-full font-bold flex items-center justify-center"
          >
            +
          </button>
        </div>
      );
    }

    return (
      <button
        onClick={AddToCart}
        className="w-8 h-8 bg-[#3435FF] hover:bg-[#5253ff] text-white rounded-full font-bold flex items-center justify-center"
      >
        +
      </button>
    );
  }

  function DisplayProduct({ product }) {
    return (
      <div className="bg-white shadow-lg rounded-2xl overflow-hidden w-60 sm:w-64 lg:w-72 transition-all duration-300 hover:shadow-2xl hover:-translate-y-2 border border-gray-100">
        <div className="bg-gradient-to-br from-blue-50 to-white p-4 border-b-2 border-[#3435FF]">
          <div className="flex justify-between items-center mb-2">
            <div>
              <div className="text-[#FF8200] text-3xl font-bold">
                {product.salePrice}€
              </div>
              <div className="text-red-500 text-xs line-through">
                Prix magasin : {product.price}€
              </div>
            </div>
            <DisplayButtons product={product} />
          </div>
        </div>

        <div className="relative bg-white h-48 flex items-center justify-center p-4">
          <img
            src={product.imageUrl || roundLogo}
            alt={product.name}
            className="max-h-full max-w-full object-contain"
          />
          {product.stock <=
            (product.productStockIncertainThreshold ||
              stockIncertainThreshold) && (
              <div className="absolute top-0 left-0 right-0 bg-[#FF8200] bg-opacity-95 text-white text-center py-2 px-4 font-bold text-sm shadow-lg">
                STOCK INCERTAIN
              </div>
            )}
        </div>

        <div className="p-4">
          <h3 className="text-[#3435FF] text-lg font-bold mb-1 line-clamp-2 min-h-[3.5rem]">
            {product.name}
          </h3>

          <button
            className="w-full bg-gradient-to-r from-[#3435FF] to-[#5253ff] hover:from-[#5253ff] hover:to-[#3435FF] text-white py-2 rounded-lg font-semibold transition-all shadow-md hover:shadow-lg"
            onClick={() => setSelectedProduct(product)}
          >
            Voir les détails
          </button>
        </div>
      </div>
    );
  }

  // Carte d'un produit à variantes (#121)
  function DisplayGroup({ group }) {
    const inCart = group.variants.reduce(
      (n, v) => n + (Number(cart?.content?.[String(v.id)]) || 0), 0);
    return (
      <div className="bg-white shadow-lg rounded-2xl overflow-hidden w-60 sm:w-64 lg:w-72 transition-all duration-300 hover:shadow-2xl hover:-translate-y-2 border border-gray-100">
        <div className="bg-gradient-to-br from-blue-50 to-white p-4 border-b-2 border-[#3435FF]">
          <div className="flex justify-between items-center mb-2">
            <div>
              <div className="text-xs text-gray-500">à partir de</div>
              <div className="text-[#FF8200] text-3xl font-bold">
                {euro(group.minSalePrice)}
              </div>
            </div>
            {inCart > 0 && (
              <span className="px-2 py-1 bg-[#3435FF] text-white text-xs rounded-full font-semibold">
                {inCart} au panier
              </span>
            )}
          </div>
        </div>

        <div className="relative bg-white h-48 flex items-center justify-center p-4">
          <img
            src={group.imageUrl || roundLogo}
            alt={group.name}
            className="max-h-full max-w-full object-contain"
          />
          {group.totalStock <= (group.productStockIncertainThreshold || stockIncertainThreshold) && (
            <div className="absolute top-0 left-0 right-0 bg-[#FF8200] bg-opacity-95 text-white text-center py-2 px-4 font-bold text-sm shadow-lg">
              STOCK INCERTAIN
            </div>
          )}
        </div>

        <div className="p-4">
          <h3 className="text-[#3435FF] text-lg font-bold mb-1 line-clamp-2">
            {group.name}
          </h3>
          <p className="text-xs text-gray-500 mb-2 min-h-[1rem]">{optionsSummary(group.options)}</p>

          <button
            className="w-full bg-gradient-to-r from-[#3435FF] to-[#5253ff] hover:from-[#5253ff] hover:to-[#3435FF] text-white py-2 rounded-lg font-semibold transition-all shadow-md hover:shadow-lg"
            onClick={() => openGroup(group)}
          >
            Choisir taille, couleur…
          </button>
        </div>
      </div>
    );
  }

  const chosenVariant = selectedGroup ? findVariant(selectedGroup, selection) : null;

  return (
    <div className="px-8 mx-auto mb-12  overflow-hidden">
      <Slider {...settings}>
        {items.map(item => (
          <div key={item.id} className="p-2 sm:p-4">
            {item.isGroup ? <DisplayGroup group={item} /> : <DisplayProduct product={item} />}
          </div>
        ))}
      </Slider>

      {/* Fenêtre d'un produit à variantes (#121) */}
      {selectedGroup && (
        <div
          className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 p-4 backdrop-blur-sm"
          onClick={() => setSelectedGroup(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl relative overflow-hidden max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-gradient-to-r from-[#3435FF] to-[#5253ff] p-6 text-white">
              <button
                onClick={() => setSelectedGroup(null)}
                className="absolute top-4 right-4 w-10 h-10 bg-white bg-opacity-20 hover:bg-opacity-30 rounded-full flex items-center justify-center text-white text-2xl font-bold transition-all"
                aria-label="Fermer"
              >
                ✕
              </button>
              <h2 className="text-3xl font-bold pr-12">{selectedGroup.name}</h2>
            </div>

            <div className="p-6">
              <div className="grid md:grid-cols-2 gap-6">
                <div className="bg-gray-50 rounded-xl p-6 flex items-center justify-center">
                  <img
                    src={selectedGroup.imageUrl || roundLogo}
                    alt={selectedGroup.name}
                    className="max-h-80 max-w-full object-contain"
                  />
                </div>

                <div>
                  {selectedGroup.description && (
                    <div className="mb-4 p-3 bg-blue-50 rounded-lg text-sm text-gray-700">
                      {selectedGroup.description}
                    </div>
                  )}

                  {selectedGroup.maxOrder && (
                    <p className="mb-4 text-sm text-gray-600">
                      {selectedGroup.maxOrder} au maximum par commande, toutes tailles et couleurs confondues.
                    </p>
                  )}

                  {selectedGroup.options.map((option) => (
                    <div key={option.name} className="mb-4">
                      <p className="text-sm font-bold text-[#3435FF] mb-2">{option.name}</p>
                      <div className="flex flex-wrap gap-2">
                        {option.values.map((value) => {
                          const active = selection[option.name] === value;
                          const available = isValueAvailable(selectedGroup, selection, option.name, value);
                          return (
                            <button
                              key={value}
                              type="button"
                              onClick={() => setSelection((prev) => ({ ...prev, [option.name]: active ? undefined : value }))}
                              title={available ? "" : "Épuisé avec les choix actuels"}
                              className={
                                "px-4 py-2 rounded-lg border-2 font-semibold transition " +
                                (active
                                  ? "border-[#3435FF] bg-[#3435FF] text-white"
                                  : available
                                    ? "border-[#3435FF] text-[#3435FF] hover:bg-blue-50"
                                    : "border-gray-200 text-gray-400 line-through")
                              }
                            >
                              {value}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}

                  <div className="border-t pt-4 mt-2">
                    {chosenVariant ? (
                      <>
                        <div className="flex items-baseline gap-3 mb-1">
                          <span className="text-4xl font-bold text-[#FF8200]">{euro(chosenVariant.salePrice)}</span>
                          <span className="text-xl text-red-500 line-through">{euro(chosenVariant.price)}</span>
                        </div>
                        <div className="text-green-600 font-semibold mb-2">
                          Économie : {(chosenVariant.price - chosenVariant.salePrice).toFixed(2)}€
                        </div>
                        {Number(chosenVariant.stock) > 0 ? (
                          <>
                            {chosenVariant.stock <= (chosenVariant.productStockIncertainThreshold || stockIncertainThreshold) && (
                              <p className="text-[#FF8200] font-bold mb-2">⚠️ Stock incertain</p>
                            )}
                            <p className="text-gray-700 mb-3">{chosenVariant.stock} unité(s) disponible(s)</p>
                            <DisplayButtons product={chosenVariant} />
                          </>
                        ) : (
                          <p className="text-red-600 font-semibold">Épuisé dans ce choix</p>
                        )}
                      </>
                    ) : (
                      <>
                        <div className="text-sm text-gray-500">à partir de</div>
                        <div className="text-4xl font-bold text-[#FF8200] mb-2">{euro(selectedGroup.minSalePrice)}</div>
                        <p className="text-gray-600">
                          Choisissez {selectedGroup.options.map((o) => o.name.toLowerCase()).join(", ")} pour voir le prix et ajouter au panier.
                        </p>
                      </>
                    )}
                  </div>

                  {selectedGroup.variants.some((v) => cart?.content?.[String(v.id)]) && (
                    <div className="mt-4 p-3 bg-gray-50 rounded-lg text-sm">
                      <p className="font-bold text-[#3435FF] mb-1">Dans votre panier</p>
                      {selectedGroup.variants
                        .filter((v) => cart?.content?.[String(v.id)])
                        .map((v) => (
                          <p key={v.id} className="text-gray-700">
                            {variantLabel(v.variant, selectedGroup.options)} × {cart.content[String(v.id)]}
                          </p>
                        ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {selectedProduct && (
        <div
          className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 p-4 backdrop-blur-sm"
          onClick={() => setSelectedProduct(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl relative overflow-hidden max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-gradient-to-r from-[#3435FF] to-[#5253ff] p-6 text-white">
              <button
                onClick={() => setSelectedProduct(null)}
                className="absolute top-4 right-4 w-10 h-10 bg-white bg-opacity-20 hover:bg-opacity-30 rounded-full flex items-center justify-center text-white text-2xl font-bold transition-all"
              >
                ✕
              </button>
              <h2 className="text-3xl font-bold pr-12">
                {selectedProduct.name}
              </h2>
            </div>

            <div className="p-6">
              <div className="grid md:grid-cols-2 gap-6">
                {/* Image */}
                <div className="bg-gray-50 rounded-xl p-6 flex items-center justify-center">
                  <img
                    src={selectedProduct.imageUrl || roundLogo}
                    alt={selectedProduct.name}
                    className="max-h-80 max-w-full object-contain"
                  />
                </div>

                {/* Détails */}
                <div>
                  <div className="mb-6">
                    <div className="flex items-baseline gap-3 mb-2">
                      <span className="text-4xl font-bold text-[#FF8200]">
                        {selectedProduct.salePrice}€
                      </span>
                      <span className="text-xl text-red-500 line-through">
                        {selectedProduct.price}€
                      </span>
                    </div>
                    <div className="text-green-600 font-semibold">
                      Économie : {(selectedProduct.price - selectedProduct.salePrice).toFixed(2)}€
                    </div>
                  </div>

                  {selectedProduct.stock <= (selectedProduct.productStockIncertainThreshold || stockIncertainThreshold) && (
                    <div className="bg-[#FF8200] bg-opacity-10 border-l-4 border-[#FF8200] p-4 mb-4">
                      <p className="text-[#FF8200] font-bold">⚠️ Stock incertain</p>
                    </div>
                  )}

                  {selectedProduct.description && (
                    <div className="mb-6">
                      <h3 className="text-lg font-bold text-[#3435FF] mb-2">Description</h3>
                      <p className="text-gray-700">{selectedProduct.description}</p>
                    </div>
                  )}

                  <div className="mb-6">
                    <h3 className="text-lg font-bold text-[#3435FF] mb-2">Stock disponible</h3>
                    <p className="text-gray-700">{selectedProduct.stock} unité(s)</p>
                  </div>

                  <DisplayButtons product={selectedProduct} />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default ProductCarousel;
