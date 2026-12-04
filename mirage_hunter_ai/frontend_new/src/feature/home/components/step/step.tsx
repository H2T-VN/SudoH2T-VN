import {
  IoCubeOutline,
  IoLayersOutline,
  IoStatsChartOutline,
  IoLocateOutline,
  IoCheckmarkCircleOutline,
} from "react-icons/io5";

import styles from "./step.module.css";

const steps = [
  {
    number: "01",
    title: "Select a model",
    description: "Select the model of the photo classification to test.",
    icon: IoCubeOutline,
  },
  {
    number: "02",
    title: "Select the data set",
    description: "The upload of the images and files labels.csv contains the standard label.",
    icon: IoLayersOutline,
  },
  {
    number: "03",
    title: "Evaluate on original images",
    description: "Compare the model's predictions to the standard label.",
    icon: IoStatsChartOutline,
  },
  {
    number: "04",
    title: "Create hunt",
    description: "Change the image to find cases of wrong predictive patterns.",
    icon: IoLocateOutline,
  },
  {
    number: "05",
    title: "Verify failure",
    description: "Replay and save the verified failure as a test case.",
    icon: IoCheckmarkCircleOutline,
  },
] as const;

const Step = () => {
  return (
    <section id="history" className={styles.section} aria-labelledby="steps-title">
      <div className={styles.intro}>
        <h2 id="steps-title" className={styles.title}>
          The test procedure
        </h2>

        <p className={styles.lead}>
          Compare the predictions on the original and the modified photos with the standard label.
        </p>
      </div>

      <ol className={styles.grid}>
        {steps.map(({ number, title, description, icon: StepIcon }) => (
          <li
            key={number}
            className={
              number === "04"
                ? `${styles.card} ${styles.highlighted}`
                : styles.card
            }
          >
            <div className={styles.cardTop} aria-hidden="true">
              <span className={styles.number}>{number}</span>
              <span className={styles.icon}>
                <StepIcon size={21} />
              </span>
            </div>

            <h3 className={styles.cardTitle}>{title}</h3>
            <p className={styles.description}>{description}</p>
          </li>
        ))}
      </ol>
    </section>
  );
};

export default Step;
