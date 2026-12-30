package com.fuse.fieldi;

import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Matrix;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.util.DisplayMetrics;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.Toast;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.camera.core.CameraSelector;
import androidx.camera.core.ImageCapture;
import androidx.camera.core.ImageCaptureException;
import androidx.camera.core.Preview;
import androidx.camera.lifecycle.ProcessCameraProvider;
import androidx.camera.view.PreviewView;
import androidx.core.content.ContextCompat;
import androidx.exifinterface.media.ExifInterface;
import com.google.common.util.concurrent.ListenableFuture;
import java.io.File;
import java.io.FileOutputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Genuine embedded in-app CameraX capture screen for FIELD-I Session Quick Capture.
 * Provides live preview, front/rear lens switching, shutter button, in-app preview,
 * retake, discard, and confirms locally persisted JPEG output without launching the
 * external Android Camera app.
 */
public class FieldICameraActivity extends AppCompatActivity {
    static final String EXTRA_PHOTO_PATH = "photoPath";
    static final String EXTRA_CAPTURED_AT = "capturedAt";

    private PreviewView previewView;
    private ImageView capturedPreview;
    private LinearLayout liveControls;
    private LinearLayout reviewControls;

    private ProcessCameraProvider cameraProvider;
    private ImageCapture imageCapture;
    private ExecutorService cameraExecutor;
    private boolean useFrontCamera = false;
    private File currentPhotoFile;
    private long capturedAtMs = 0L;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        cameraExecutor = Executors.newSingleThreadExecutor();
        buildUi();
        startCamera();
    }

    private void buildUi() {
        DisplayMetrics dm = getResources().getDisplayMetrics();
        int pad = Math.round(16 * dm.density);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#202124"));

        previewView = new PreviewView(this);
        root.addView(previewView, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT
        ));

        capturedPreview = new ImageView(this);
        capturedPreview.setScaleType(ImageView.ScaleType.FIT_CENTER);
        capturedPreview.setBackgroundColor(Color.parseColor("#202124"));
        capturedPreview.setVisibility(View.GONE);
        root.addView(capturedPreview, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT
        ));

        // Top close button
        Button closeBtn = makePillButton("Close", "#E6303134", "#E8EAED");
        closeBtn.setOnClickListener(v -> cancelAndCleanup());
        FrameLayout.LayoutParams closeParams = new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.WRAP_CONTENT,
            Math.round(40 * dm.density),
            Gravity.TOP | Gravity.START
        );
        closeParams.setMargins(pad, Math.round(40 * dm.density), pad, 0);
        root.addView(closeBtn, closeParams);

        // Bottom live controls (Flip + Shutter)
        liveControls = new LinearLayout(this);
        liveControls.setOrientation(LinearLayout.HORIZONTAL);
        liveControls.setGravity(Gravity.CENTER);
        liveControls.setPadding(pad, pad, pad, Math.round(32 * dm.density));

        Button flipBtn = makePillButton("Flip", "#E6303134", "#E8EAED");
        flipBtn.setOnClickListener(v -> {
            useFrontCamera = !useFrontCamera;
            startCamera();
        });

        View shutterBtn = new View(this);
        int shutterSize = Math.round(72 * dm.density);
        GradientDrawable shutterBg = new GradientDrawable();
        shutterBg.setShape(GradientDrawable.OVAL);
        shutterBg.setColor(Color.parseColor("#E8EAED"));
        shutterBg.setStroke(Math.round(4 * dm.density), Color.parseColor("#5F6368"));
        shutterBtn.setBackground(shutterBg);
        shutterBtn.setContentDescription("Take photograph");
        shutterBtn.setOnClickListener(v -> takePhoto());
        LinearLayout.LayoutParams shutterParams = new LinearLayout.LayoutParams(shutterSize, shutterSize);
        shutterParams.setMargins(Math.round(28 * dm.density), 0, Math.round(28 * dm.density), 0);

        Button spacer = makePillButton("Flip", "#00000000", "#00000000");
        spacer.setEnabled(false);

        liveControls.addView(flipBtn);
        liveControls.addView(shutterBtn, shutterParams);
        liveControls.addView(spacer);

        FrameLayout.LayoutParams liveParams = new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.WRAP_CONTENT,
            Gravity.BOTTOM
        );
        root.addView(liveControls, liveParams);

        // Bottom review controls (Discard / Retake / Use Photo)
        reviewControls = new LinearLayout(this);
        reviewControls.setOrientation(LinearLayout.HORIZONTAL);
        reviewControls.setGravity(Gravity.CENTER);
        reviewControls.setVisibility(View.GONE);
        reviewControls.setPadding(pad, pad, pad, Math.round(32 * dm.density));

        Button retakeBtn = makePillButton("Retake", "#E6303134", "#E8EAED");
        retakeBtn.setOnClickListener(v -> retakePhoto());

        Button useBtn = makePillButton("Use Photo", "#E8EAED", "#202124");
        useBtn.setOnClickListener(v -> confirmPhoto());
        LinearLayout.LayoutParams useParams = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            Math.round(44 * dm.density)
        );
        useParams.setMargins(Math.round(16 * dm.density), 0, 0, 0);

        reviewControls.addView(retakeBtn);
        reviewControls.addView(useBtn, useParams);
        root.addView(reviewControls, liveParams);

        setContentView(root);
    }

    private Button makePillButton(String label, String bgHex, String fgHex) {
        DisplayMetrics dm = getResources().getDisplayMetrics();
        Button btn = new Button(this);
        btn.setText(label);
        btn.setAllCaps(false);
        btn.setTextColor(Color.parseColor(fgHex));
        btn.setTextSize(14);
        btn.setPadding(Math.round(18 * dm.density), 0, Math.round(18 * dm.density), 0);
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(999 * dm.density);
        bg.setColor(Color.parseColor(bgHex));
        btn.setBackground(bg);
        return btn;
    }

    private void startCamera() {
        ListenableFuture<ProcessCameraProvider> future = ProcessCameraProvider.getInstance(this);
        future.addListener(() -> {
            try {
                cameraProvider = future.get();
                Preview preview = new Preview.Builder().build();
                preview.setSurfaceProvider(previewView.getSurfaceProvider());

                imageCapture = new ImageCapture.Builder()
                    .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
                    .build();

                CameraSelector selector = useFrontCamera
                    ? CameraSelector.DEFAULT_FRONT_CAMERA
                    : CameraSelector.DEFAULT_BACK_CAMERA;

                if (!cameraProvider.hasCamera(selector)) {
                    selector = CameraSelector.DEFAULT_BACK_CAMERA;
                    useFrontCamera = false;
                }

                cameraProvider.unbindAll();
                cameraProvider.bindToLifecycle(this, selector, preview, imageCapture);
            } catch (Exception ex) {
                Toast.makeText(this, "Camera unavailable: " + ex.getMessage(), Toast.LENGTH_SHORT).show();
                cancelAndCleanup();
            }
        }, ContextCompat.getMainExecutor(this));
    }

    private void takePhoto() {
        if (imageCapture == null) return;
        File dir = new File(getFilesDir(), "quick_capture");
        if (!dir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
        }
        long now = System.currentTimeMillis();
        File rawFile = new File(dir, "qc_" + now + ".jpg");
        ImageCapture.OutputFileOptions outputOptions =
            new ImageCapture.OutputFileOptions.Builder(rawFile).build();

        imageCapture.takePicture(
            outputOptions,
            cameraExecutor,
            new ImageCapture.OnImageSavedCallback() {
                @Override
                public void onImageSaved(@NonNull ImageCapture.OutputFileResults output) {
                    downscaleInPlace(rawFile, 1280, 82);
                    capturedAtMs = now;
                    currentPhotoFile = rawFile;
                    Bitmap bitmap = BitmapFactory.decodeFile(rawFile.getAbsolutePath());
                    runOnUiThread(() -> {
                        if (bitmap != null) {
                            capturedPreview.setImageBitmap(bitmap);
                        }
                        capturedPreview.setVisibility(View.VISIBLE);
                        previewView.setVisibility(View.GONE);
                        liveControls.setVisibility(View.GONE);
                        reviewControls.setVisibility(View.VISIBLE);
                    });
                }

                @Override
                public void onError(@NonNull ImageCaptureException exception) {
                    runOnUiThread(() -> Toast.makeText(
                        FieldICameraActivity.this,
                        "Capture failed: " + exception.getMessage(),
                        Toast.LENGTH_SHORT
                    ).show());
                }
            }
        );
    }

    private void downscaleInPlace(File file, int maxDim, int quality) {
        try {
            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(file.getAbsolutePath(), opts);
            int sample = 1;
            while (opts.outWidth / sample > maxDim || opts.outHeight / sample > maxDim) {
                sample *= 2;
            }
            BitmapFactory.Options decodeOpts = new BitmapFactory.Options();
            decodeOpts.inSampleSize = sample;
            Bitmap bmp = BitmapFactory.decodeFile(file.getAbsolutePath(), decodeOpts);
            if (bmp == null) return;

            int rotation = 0;
            try {
                ExifInterface exif = new ExifInterface(file.getAbsolutePath());
                int orientation = exif.getAttributeInt(
                    ExifInterface.TAG_ORIENTATION,
                    ExifInterface.ORIENTATION_NORMAL
                );
                if (orientation == ExifInterface.ORIENTATION_ROTATE_90) rotation = 90;
                else if (orientation == ExifInterface.ORIENTATION_ROTATE_180) rotation = 180;
                else if (orientation == ExifInterface.ORIENTATION_ROTATE_270) rotation = 270;
            } catch (Exception ignored) {
            }

            if (rotation != 0) {
                Matrix matrix = new Matrix();
                matrix.postRotate(rotation);
                Bitmap rotated = Bitmap.createBitmap(bmp, 0, 0, bmp.getWidth(), bmp.getHeight(), matrix, true);
                if (rotated != bmp) {
                    bmp.recycle();
                    bmp = rotated;
                }
            }

            try (FileOutputStream out = new FileOutputStream(file, false)) {
                bmp.compress(Bitmap.CompressFormat.JPEG, quality, out);
                out.flush();
            }
            bmp.recycle();
        } catch (Exception ignored) {
            // Keep original captured file safely
        }
    }

    private void retakePhoto() {
        deleteCurrentFile();
        capturedPreview.setImageDrawable(null);
        capturedPreview.setVisibility(View.GONE);
        reviewControls.setVisibility(View.GONE);
        previewView.setVisibility(View.VISIBLE);
        liveControls.setVisibility(View.VISIBLE);
    }

    private void confirmPhoto() {
        if (currentPhotoFile == null || !currentPhotoFile.exists()) {
            cancelAndCleanup();
            return;
        }
        Intent result = new Intent();
        result.putExtra(EXTRA_PHOTO_PATH, currentPhotoFile.getAbsolutePath());
        result.putExtra(EXTRA_CAPTURED_AT, capturedAtMs);
        setResult(RESULT_OK, result);
        finish();
    }

    private void cancelAndCleanup() {
        deleteCurrentFile();
        setResult(RESULT_CANCELED);
        finish();
    }

    private void deleteCurrentFile() {
        if (currentPhotoFile != null && currentPhotoFile.exists()) {
            //noinspection ResultOfMethodCallIgnored
            currentPhotoFile.delete();
        }
        currentPhotoFile = null;
    }

    @Override
    protected void onDestroy() {
        if (cameraProvider != null) {
            try {
                cameraProvider.unbindAll();
            } catch (Exception ignored) {
            }
        }
        if (cameraExecutor != null) {
            cameraExecutor.shutdown();
        }
        super.onDestroy();
    }
}
