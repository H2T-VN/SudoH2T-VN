# Datasets

The judged demo uses 92 reviewed [fast.ai Imagenette](https://github.com/fastai/imagenette) images. The selected source IDs, class IDs and output filenames are listed in [the demo manifest](imagenette-demo-92.csv). Images are obtained from the original source and stored outside Git.

Download the 160px Imagenette archive listed by fast.ai. From `mirage_hunter_ai/`, run the following in a Python environment with Pillow installed:

```sh
python backend/scripts/prepare_imagenette_demo.py /path/to/imagenette2-160.tgz demo-data/dataset
```

The script selects by source ID because fast.ai changed the train/validation split between archive versions. The rebuilt set from Imagenette v2 was checked against all 92 existing demo images for identical RGB pixels. Use the result for demo replay. For training or held-out benchmarking, use the partitions declared in the Kaggle experiment.

To prepare a dataset ZIP for Render, archive the contents of `demo-data/dataset/` with `labels.csv` and `images/` at the ZIP root.
