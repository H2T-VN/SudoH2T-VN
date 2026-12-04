import {
  IoCheckmarkCircleOutline,
  IoCloseCircleOutline,
} from "react-icons/io5";
import styles from "./example.module.css";

const imageUrl = `${import.meta.env.BASE_URL}example-dog.jpg`;
const imageSource =
  "https://commons.wikimedia.org/wiki/File:Golden_Retriever_Carlos_ist_m%C3%BCde_(10579517876).jpg";

const examples = [
  {
    title: "Original image",
    alt: "Golden Retriever in the original photo",
    prediction: "The dog.",
    blurred: false,
    correct: true,
  },
  {
    title: "Image after blur",
    alt: "The same Golden Retriever dog in the photo has faded.",
    prediction: "The cat.",
    blurred: true,
    correct: false,
  },
];

const Example = () => {
  return (
    <section id="demo" className={styles.section} aria-labelledby="example-title">
      <h2 id="example-title" className={styles.title}>
        Is the model still identifiable when it changes?
      </h2>

      <p className={styles.description}>
        Mirage Hunter AI compares the predictions on the original and altered images to the standard label. When the model predicts incorrectly, the parameter storage system changes so that it can run back and verify the error.
      </p>

      <div className={styles.grid}>
        {examples.map(({ title, alt, prediction, blurred, correct }) => {
          const StatusIcon = correct
            ? IoCheckmarkCircleOutline
            : IoCloseCircleOutline;

          return (
            <article className={styles.card} key={title}>
              <div className={styles.imageFrame}>
                <img
                  className={blurred ? styles.blurredImage : styles.image}
                  src={imageUrl}
                  alt={alt}
                  loading="lazy"
                />
              </div>

              <div className={styles.cardBody}>
                <h3 className={styles.cardTitle}>{title}</h3>

                <dl className={styles.details}>
                  <dt>Ground-truth label</dt>
                  <dd>The dog.</dd>
                  <dt>Model prediction</dt>
                  <dd>{prediction}</dd>
                </dl>

                <p className={`${styles.status} ${correct ? styles.correct : styles.incorrect}`}>
                  <StatusIcon size={18} aria-hidden="true" />
                  {correct ? "The prediction is correct." : "Wrong prediction"}
                </p>
              </div>
            </article>
          );
        })}
      </div>

      <p className={styles.note}>
        Example illustration · Simulated predictive results
      </p>
      <p className={styles.credit}>
        The picture of <a href={imageSource}>Dirk Vorderstraße</a> ·{" "}
        <a href="https://creativecommons.org/licenses/by/2.0/">CC BY 2.0</a> ·
        {" "}The second image is blurred.
      </p>
    </section>
  );
};

export default Example;
