# Legacy scaffold walkthrough

1. Start the Compose stack and open `http://localhost:3000`.
2. Show the dashboard backend and AI connectivity indicators.
3. Open **Create experiment** and inspect the image and label form. The run button is disabled in the scaffold.
4. Open **Models**, **Results**, and **Minimization** to show their **Not implemented** states.
5. In a terminal, call `/api/health` and `/api/health/ai`.
6. To demonstrate service recovery, stop the AI container, observe the structured HTTP 503 from `/api/health/ai`, then restart the container.

The integrated competition footage and real inference results are documented on the [default branch](https://github.com/H2T-VN/SudoH2T-VN).
