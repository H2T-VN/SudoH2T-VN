import { Link } from "react-router-dom";
import styles from "./heroBanner.module.css";

const HeroBanner = () => {
  return (
    <section id="about" className={styles.hero} aria-labelledby="hero-title">
      <div className={styles.grid} aria-hidden="true" />

      <div className={styles.content}>
        <h1 id="hero-title" className={styles.title}>
          Find model failures
          <br />
          <span>before it's released.</span>
        </h1>

        <p className={styles.description}>
          Test the image classification model with variations such as dimming, changing brightness, and JPEG compression. Save the wrong prediction cases for reset and re-testing.
        </p>

        <div className={styles.actions}>
          <Link className={styles.primaryButton} to="/hunts/new">
            Demo
          </Link>

          <Link className={styles.secondaryButton} to="/models">
            Upload model
          </Link>
        </div>
      </div>

      <figure className={styles.visual} aria-label="Examples of photo transformations">
        <div className={`${styles.orbit} ${styles.orbitOuter}`} aria-hidden="true" />
        <div className={`${styles.orbit} ${styles.orbitInner}`} aria-hidden="true" />

        <div className={styles.core} aria-hidden="true">
          <strong>MH</strong>
          <span>ROBUSTNESS LAB</span>
        </div>

        <div className={`${styles.node} ${styles.nodeBrightness}`}>
          <span>Brightness</span>
          <strong>−32%</strong>
        </div>

        <div className={`${styles.node} ${styles.nodeBlur}`}>
          <span>Blur</span>
          <strong>σ 1.8</strong>
        </div>

        <div className={`${styles.node} ${styles.nodeJpeg}`}>
          <span>JPEG</span>
          <strong>Q 12</strong>
        </div>

        <figcaption className={styles.caption}>
          Conversion parameters used to test the model
        </figcaption>
      </figure>
    </section>
  );
};

export default HeroBanner;
