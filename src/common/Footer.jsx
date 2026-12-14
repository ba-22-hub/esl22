import React from "react";
import { Link, useNavigate } from "react-router-dom";

import banqueLogo from "../assets/logos/logo_ba_Côtes_d'Armor.webp";

const Footer = () => {
    const  navigate  = useNavigate()

    return (
        <footer className="bg-[#1B62D4] mt-20">
            <div className="max-w-7xl mx-auto px-6 lg:px-12 py-10">

                <div className="grid md:grid-cols-4 gap-8 items-start">

                    {/* Logos + baseline */}
                    <div className="space-y-4">
                        {/* Le logo est sur fond transparent avec du texte bleu
                            marine : sur le bleu du pied de page il disparaîtrait,
                            d'où le cartouche blanc. */}
                        <p className="text-sm text-blue-100 leading-relaxed max-w-xs">
                            L'<span className="font-semibold text-white">Épicerie Solidaire en Ligne</span> est
                            une initiative de la Banque Alimentaire des Côtes d'Armor.
                        </p>

                        <a
                            href="https://ba22.banquealimentaire.org/"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-block hover:opacity-80 transition-opacity duration-200"
                            title="Site de la Banque Alimentaire des Côtes d'Armor"
                        >
                            <img
                                src={banqueLogo}
                                alt="Banque Alimentaire des Côtes d'Armor"
                                className="h-10 lg:h-12 w-auto object-contain"
                            />
                        </a>
                    </div>

                    {/* Colonne 1 */}
                    <div className="space-y-3">
                        <h4 className="text-white font-semibold text-base tracking-wide">
                            Informations
                        </h4>

                        <a
                            onClick={() => navigate("/legal-mentions")}
                            className="block text-sm text-blue-100 hover:text-rayonorange transition-colors duration-200 cursor-pointer"
                        >
                            Mentions légales
                        </a>

                        <a
                            onClick={() => navigate("/confidentiality")}
                            className="block text-sm text-blue-100 hover:text-rayonorange transition-colors duration-200 cursor-pointer"
                        >
                            Politique de confidentialité
                        </a>

                        <a
                            onClick={() => navigate("/operating-charter")}
                            className="block text-sm text-blue-100 hover:text-rayonorange transition-colors duration-200 cursor-pointer"
                        >
                            Charte de fonctionnement
                        </a>
                        <a
                            onClick={() => navigate("/cgu")}
                            className="block text-sm text-blue-100 hover:text-rayonorange transition-colors duration-200 cursor-pointer"
                        >
                            CGU
                        </a>
                    </div>

                    {/* Colonne 2 */}
                    <div className="space-y-3">
                        <h4 className="text-white font-semibold text-base tracking-wide">
                            Navigation
                        </h4>

                        <Link
                            to="/catalog"
                            className="block text-sm text-blue-100 hover:text-rayonorange transition-colors duration-200"
                        >
                            Nos produits
                        </Link>

                        <Link
                            to="/how-it-works"
                            className="block text-sm text-blue-100 hover:text-rayonorange transition-colors duration-200"
                        >
                            Comment ça marche ?
                        </Link>

                        <Link
                            to="/contact"
                            className="block text-sm text-blue-100 hover:text-rayonorange transition-colors duration-200"
                        >
                            Nous contacter
                        </Link>

                        <Link to="/Faq" className="block text-sm text-blue-100 hover:text-rayonorange transition-colors duration-200">
                            Questions fréquentes (FAQ)
                        </Link>

                        {/* Une personne accompagnée par un service social reçoit un
                            lien d'accès par courriel, valable quelques heures. Sans
                            cette entrée, elle n'aurait aucun moyen d'en obtenir un
                            nouveau : elle n'a ni compte ni mot de passe. */}
                        <Link
                            to="/demander-un-lien"
                            className="block text-sm text-blue-100 hover:text-rayonorange transition-colors duration-200"
                        >
                            Recevoir mon lien d'accès
                        </Link>
                    </div>

                    {/* Colonne 3 */}
                    <div className="space-y-3">
                        <h4 className="text-white font-semibold text-base tracking-wide">
                            Contact
                        </h4>

                        {/* <wbr /> : si la colonne est trop étroite, l'adresse
                            se coupe proprement après le @ plutôt qu'au hasard. */}
                        <a
                            href="mailto:ba220.epicerie@banquealimentaire.org"
                            className="block text-sm text-blue-100 hover:text-rayonorange transition-colors duration-200"
                        >
                            ba220.epicerie@<wbr />banquealimentaire.org
                        </a>

                        <a
                            href="https://www.instagram.com/banque.alimentaire22/"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block text-sm text-blue-100 hover:text-rayonorange transition-colors duration-200"
                        >
                            Instagram
                        </a>
                    </div>

                </div>

                {/* Barre basse */}
                <div className="border-t border-blue-400/30 mt-10 pt-5 flex justify-center">
                    <p className="text-sm text-blue-200">
                        © {new Date().getFullYear()} ESL22 — Tous droits réservés
                    </p>
                </div>

            </div>
        </footer>
    );
};

export default Footer;
