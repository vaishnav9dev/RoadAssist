import Navbar from "../components/Navbar";
import Hero from "../components/Hero";
import Services from "../components/Services";
import HowItWorks from "../components/HowItWorks";
import Footer from "../components/Footer";
import RequestPage from "../pages/RequestPage";

function HomePage() {
  return (
    <>
      <Navbar />
      <Hero />
      <Services />
      <HowItWorks />
      <Footer />
    </>
  );
}

export default HomePage;