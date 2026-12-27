// Importing dependencies
import {
  Routes,
  Route,
  Link,
  useNavigate,
  Outlet,
} from "react-router-dom";
import React from 'react';
import { Toaster } from "react-hot-toast";
import { useState } from "react";
import 'leaflet/dist/leaflet.css';


import { useAuthor } from "@context/AuthorContext.jsx";

// Importing the style
import './styles/navbar.css'

// Importing all the pages
import About from '@pages/About.jsx'
import Cart from '@pages/Cart.jsx'
import Catalog from '@pages/Catalog.jsx'
import Delivery from '@pages/Delivery.jsx'
import Contact from '@pages/Contact.jsx'
import ForgotPassword from '@pages/ForgotPassword.jsx'
import Home from '@pages/Home.jsx'
import HowItWorks from '@pages/HowItWorks.jsx'
import Login from '@pages/Login.jsx'
import More from '@pages/More.jsx'
import News from '@pages/News.jsx'
import Sponsor from '@pages/Sponsor.jsx'
import Account from "@pages/Account.jsx";
import PaymentSuccess from "@pages/PaymentSuccess.jsx";
import ResetPassword from "./pages/ResetPassword";
import ChosePickUpPoint from "@pages/ChosePickUpPoint.jsx";
import ChoixTournee from "@pages/ChoixTournee.jsx";
import { IS_TOURNEE } from "@lib/deliveryMode.js";
import Faq from "./pages/Faq";
import Confidentiality from "@pages/Confidentiality";
import LegalMentions from "./pages/LegalMentions";
import OperatingCharter from "./pages/OperatingCharter";
import UrgentBeneficiaryTable from "@pages/dashboard/UrgentBeneficiaryTable.jsx";
import CartSummaryBar from "@common/CartSummaryBar.jsx";
import AccesUrgent from "@pages/AccesUrgent.jsx";
import DemanderUnLien from "@pages/DemanderUnLien.jsx";

// Importing common components
import Footer from "@common/Footer.jsx";
import ClientNavbar from "@common/ClientNavbar";
import UrgentOrderBanner from "@common/UrgentOrderBanner.jsx";
import OrderEditBanner from "@common/OrderEditBanner.jsx";
import FirstConnection from "./pages/FirstConnection";
import Cgu from "./pages/Cgu";
import ScrollToTop from "@common/ScrollToTop.jsx";

/**
 * A component wrapping all the website pages.
 * @returns {React.ReactElement} App component.
 */
function App() {
  const { user } = useAuthor()
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  return (
    <div className="min-h-screen bg-[#FEF7F1]">
      <Toaster position="top-right" />

      <ClientNavbar></ClientNavbar>
      <UrgentOrderBanner />
      <OrderEditBanner />
      <CartSummaryBar />
      <ScrollToTop />

      {/* Creating the routes to the website pages */}
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/about" element={<About />} />
        <Route path="/cart" element={<Cart />} />
        <Route path="/catalog" element={<Catalog />} />
        <Route path="/delivery" element={<Delivery />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/how-it-works" element={<HowItWorks />} />
        <Route path="/login" element={<Login />} />
        <Route path="/more" element={<More />} />
        <Route path="/news" element={<News />} />
        <Route path="/sponsor" element={<Sponsor />} />
        <Route path="/account" element={<Account />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/payment-success" element={<PaymentSuccess />} />
        <Route path="/chose-pickup-point" element={IS_TOURNEE ? <ChoixTournee /> : <ChosePickUpPoint />} />
        <Route path="/Faq" element={<Faq />} />
        <Route path="/confidentiality" element={<Confidentiality />} />
        <Route path="/legal-mentions" element={<LegalMentions />} />
        <Route path="/operating-charter" element={<OperatingCharter />} />
        <Route path="/cgu" element={<Cgu />} />
        <Route path="/first-connection" element={<FirstConnection />} />
        {/* Gestion des fiches bénéficiaires "colis urgent" par un compte MDS.
            Le contrôle d'accès est fait dans le composant lui-même (il
            redirige si l'utilisateur n'est ni MDS ni admin). */}
        <Route path="/urgent-beneficiaries" element={<UrgentBeneficiaryTable />} />
        {/* Atterrissage du lien d'accès adressé à un bénéficiaire autorisé à
            composer lui-même son colis. La session est ouverte par Supabase au
            chargement ; la page vérifie que l'accès est toujours valable. */}
        <Route path="/acces-urgent" element={<AccesUrgent />} />
        {/* Le lien reçu par courriel ne vaut que quelques heures, alors qu'une
            aide peut courir plusieurs semaines : cette page permet d'en
            obtenir un nouveau sans repasser par le centre social. */}
        <Route path="/demander-un-lien" element={<DemanderUnLien />} />
        {/* {/* Redirecting to Error404 page if the route does not exist */}
        {/* <Route path="*" element={<div className="text-center mt-20 text-2xl">Page not found</div>} />  */}
      </Routes>

      <div className="bg-[#FEF7F1]">
        <Footer></Footer>
      </div>
    </div>
  );
}

export default App
