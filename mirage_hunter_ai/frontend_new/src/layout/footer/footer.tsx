import { Link } from "react-router-dom";
import styles from "./footer.module.css";

const Footer = () => {
  return (
    <footer className={styles.footer}>
      <div className={styles.container}>
        <div className={styles.brandBlock}>
          <Link className={styles.brand} to="/mainLayout">
            <span className={`${styles["brand-shimmer"]} ${styles.logoName}`}>Mirage Hunter</span>{" "}
            <span className={`${styles["brand-shimmer"]} ${styles.logoAccent}`}>AI</span>
          </Link>
          <p>The platform assesses the stability and error reset of the image classification model.</p>
          <div id="contact" className={styles.contactDetails}>
            <a href="mailto:hotro@gmail.com">Gmail: support_mirageHunterAi@gmail.com</a>
            <a href="tel:12345678">Hotline: 0234 678 930</a>
            <address>Address: 97 Mai Chí Thọ, Bình Trưng Ward, Ho Chi Minh City</address>
          </div>
          <p id="privacy" className={styles.privacyNote}>Privacy policy: contact information is only used to respond to requests for support.</p>
        </div>

        <nav className={styles.links} aria-label="Link at the end of the page">
          <Link to="/mainLayout#about">About</Link>
          <a href="mailto:hotro@gmail.com">Contact</a>
          <Link to="/mainLayout#privacy">Privacy policy</Link>
        </nav>
      </div>

      <div className={styles.bottomBar}>
        <p>© {new Date().getFullYear()} Mirage Hunter AI | All rights reserved | By sudoH2T-VN</p>
      </div>
    </footer>
  );
};

export default Footer;
