package com.fuse.fieldi;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Matrix;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.ContactsContract;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.util.DisplayMetrics;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.Toast;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.camera.core.CameraSelector;
import androidx.camera.core.ImageCapture;
import androidx.camera.core.ImageCaptureException;
import androidx.camera.core.Preview;
import androidx.camera.lifecycle.ProcessCameraProvider;
import androidx.camera.view.PreviewView;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.exifinterface.media.ExifInterface;
import com.google.common.util.concurrent.ListenableFuture;
import java.io.File;
import java.io.FileOutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/**
 * Self-contained, translucent floating Quick Capture host launched directly from
 * the draggable FIELD-I overlay CTA.
 *
 * CRITICAL GUARANTEE: Runs in its own excluded task affinity. Submitting or
 * cancelling calls finish() and returns the user directly to whatever app they
 * were previously using — MainActivity is NEVER launched or foregrounded.
 */
public class FieldIQuickCaptureActivity extends AppCompatActivity {
    private static final int REQ_CONTACT_PICK = 5101;
    private static final int REQ_CAMERA_PERM = 5102;
    private static final int REQ_LOCATION_PERM = 5103;
    private static final long MAX_RECENT_FIX_AGE_MS = 20_000L;
    private static final long GPS_TIMEOUT_MS = 15_000L;

    private enum Section { NOTE, CONTACT, CAMERA, PU }

    private Section activeSection = Section.NOTE;
    private final List<String> sessionIds = new ArrayList<>();
    private final List<String> sessionLabels = new ArrayList<>();
    private String selectedSessionId;
    private Spinner sessionSpinner;

    // Preserved state across section switches
    private EditText noteInput;
    private EditText contactNameInput;
    private EditText contactPhoneInput;
    private EditText contactDetailsInput;
    private String contactSource = "manual";
    private EditText puInput;
    private TextView puErrorText;

    // CameraX state (embedded directly inside this interface)
    private PreviewView previewView;
    private ImageView capturedPreview;
    private View liveCameraBar;
    private View reviewPhotoBar;
    private View cameraIdleBox;
    private ProcessCameraProvider cameraProvider;
    private ImageCapture imageCapture;
    private ExecutorService cameraExecutor;
    private boolean useFrontCamera = false;
    private File capturedPhotoFile;
    private long capturedPhotoAtMs = 0L;
    private boolean submittedSuccessfully = false;

    // Tab views & section containers
    private Button tabNote;
    private Button tabContact;
    private Button tabCamera;
    private Button tabPu;
    private View sectionNote;
    private View sectionContact;
    private View sectionCamera;
    private View sectionPu;
    private TextView summaryText;
    private TextView statusText;
    private Button submitButton;

    // Background fresh GPS acquisition
    private LocationManager locationManager;
    private LocationListener activeLocationListener;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private Runnable gpsTimeoutRunnable;
    private boolean isSubmitting = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        cameraExecutor = Executors.newSingleThreadExecutor();
        locationManager = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        loadEligibleSessions();
        buildUi();
        switchSection(Section.NOTE);
        updateSummary();
    }

    private void loadEligibleSessions() {
        sessionIds.clear();
        sessionLabels.clear();
        Set<String> enabled = FieldIOverlayService.loadEnabledSessionIds(this);
        for (String id : enabled) {
            if (id != null && !id.trim().isEmpty()) {
                sessionIds.add(id.trim());
                sessionLabels.add(FieldIQuickCaptureStore.resolveSessionLabel(this, id.trim()));
            }
        }
        String extraTarget = getIntent() != null
            ? getIntent().getStringExtra(FieldIOverlayService.EXTRA_TARGET_SESSION_ID)
            : null;
        if (extraTarget != null && sessionIds.contains(extraTarget)) {
            selectedSessionId = extraTarget;
        } else if (sessionIds.size() == 1) {
            selectedSessionId = sessionIds.get(0);
        } else if (!sessionIds.isEmpty()) {
            selectedSessionId = sessionIds.get(0);
        }
    }

    private int dp(float value) {
        DisplayMetrics dm = getResources().getDisplayMetrics();
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value, dm));
    }

    private GradientDrawable roundedBox(String fillHex, float radiusDp, String strokeHex, float strokeDp) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(Color.parseColor(fillHex));
        d.setCornerRadius(dp(radiusDp));
        if (strokeHex != null && strokeDp > 0) {
            d.setStroke(Math.max(1, dp(strokeDp)), Color.parseColor(strokeHex));
        }
        return d;
    }

    private void buildUi() {
        FrameLayout backdrop = new FrameLayout(this);
        backdrop.setBackgroundColor(Color.TRANSPARENT);
        backdrop.setPadding(dp(16), dp(24), dp(16), dp(24));
        backdrop.setOnClickListener(v -> {
            if (!isSubmitting) finish();
        });

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setBackground(roundedBox("#303134", 22, "#1FE8EAED", 1));
        card.setPadding(dp(18), dp(16), dp(18), dp(16));
        card.setClickable(true);
        card.setFocusable(true);
        FrameLayout.LayoutParams cardLp = new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.WRAP_CONTENT,
            Gravity.CENTER
        );
        backdrop.addView(card, cardLp);

        // Header
        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);

        LinearLayout titleCol = new LinearLayout(this);
        titleCol.setOrientation(LinearLayout.VERTICAL);
        TextView title = new TextView(this);
        title.setText("Quick Capture");
        title.setTextColor(Color.parseColor("#E8EAED"));
        title.setTextSize(18);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        TextView subtitle = new TextView(this);
        subtitle.setText("Saves locally without leaving your current app");
        subtitle.setTextColor(Color.parseColor("#9AA0A6"));
        subtitle.setTextSize(11.5f);
        titleCol.addView(title);
        titleCol.addView(subtitle);
        header.addView(titleCol, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        Button closeBtn = makePill("Close", "#3C4043", "#E8EAED", 12.5f);
        closeBtn.setOnClickListener(v -> {
            if (!isSubmitting) finish();
        });
        header.addView(closeBtn, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(34)));
        card.addView(header);

        // Multi-session selector when >1 active enabled session exists
        if (sessionIds.size() > 1) {
            TextView sLabel = makeLabel("Assign to active session");
            LinearLayout.LayoutParams slp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            slp.topMargin = dp(10);
            card.addView(sLabel, slp);

            sessionSpinner = new Spinner(this);
            sessionSpinner.setBackground(roundedBox("#202124", 12, "#29E8EAED", 1));
            ArrayAdapter<String> adapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, sessionLabels);
            adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
            sessionSpinner.setAdapter(adapter);
            int preselect = sessionIds.indexOf(selectedSessionId);
            if (preselect >= 0) sessionSpinner.setSelection(preselect);
            LinearLayout.LayoutParams spLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(40));
            spLp.topMargin = dp(4);
            card.addView(sessionSpinner, spLp);
        } else if (sessionIds.size() == 1) {
            TextView singleSession = new TextView(this);
            singleSession.setText("Session: " + sessionLabels.get(0));
            singleSession.setTextColor(Color.parseColor("#9AA0A6"));
            singleSession.setTextSize(12);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            lp.topMargin = dp(8);
            card.addView(singleSession, lp);
        }

        // 4 independent section tabs: Note | Contact | Camera | P.U.
        LinearLayout tabs = new LinearLayout(this);
        tabs.setOrientation(LinearLayout.HORIZONTAL);
        tabs.setBackground(roundedBox("#202124", 999, "#1FE8EAED", 1));
        tabs.setPadding(dp(3), dp(3), dp(3), dp(3));
        LinearLayout.LayoutParams tabsLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(40));
        tabsLp.topMargin = dp(12);

        tabNote = makeTabButton("Note", () -> switchSection(Section.NOTE));
        tabContact = makeTabButton("Contact", () -> switchSection(Section.CONTACT));
        tabCamera = makeTabButton("Camera", () -> switchSection(Section.CAMERA));
        tabPu = makeTabButton("P.U.", () -> switchSection(Section.PU));
        tabs.addView(tabNote, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f));
        tabs.addView(tabContact, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f));
        tabs.addView(tabCamera, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f));
        tabs.addView(tabPu, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f));
        card.addView(tabs, tabsLp);

        // Scrollable section container
        ScrollView scroll = new ScrollView(this);
        FrameLayout sectionHost = new FrameLayout(this);
        sectionNote = buildNoteSection();
        sectionContact = buildContactSection();
        sectionCamera = buildCameraSection();
        sectionPu = buildPuSection();
        sectionHost.addView(sectionNote);
        sectionHost.addView(sectionContact);
        sectionHost.addView(sectionCamera);
        sectionHost.addView(sectionPu);
        scroll.addView(sectionHost);
        LinearLayout.LayoutParams scrollLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            dp(220)
        );
        scrollLp.topMargin = dp(12);
        card.addView(scroll, scrollLp);

        // Review summary
        View divider = new View(this);
        divider.setBackgroundColor(Color.parseColor("#1FE8EAED"));
        LinearLayout.LayoutParams divLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(1));
        divLp.topMargin = dp(8);
        card.addView(divider, divLp);

        summaryText = new TextView(this);
        summaryText.setTextColor(Color.parseColor("#9AA0A6"));
        summaryText.setTextSize(11.5f);
        LinearLayout.LayoutParams sumLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        sumLp.topMargin = dp(8);
        card.addView(summaryText, sumLp);

        statusText = new TextView(this);
        statusText.setTextColor(Color.parseColor("#E8EAED"));
        statusText.setTextSize(12);
        statusText.setVisibility(View.GONE);
        LinearLayout.LayoutParams stLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        stLp.topMargin = dp(6);
        card.addView(statusText, stLp);

        submitButton = makePill("Save Field Pin", "#E8EAED", "#202124", 14.5f);
        submitButton.setTypeface(Typeface.DEFAULT_BOLD);
        submitButton.setOnClickListener(v -> handleSubmit());
        LinearLayout.LayoutParams subLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(46));
        subLp.topMargin = dp(10);
        card.addView(submitButton, subLp);

        setContentView(backdrop);
    }

    private View buildNoteSection() {
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);

        noteInput = new EditText(this);
        noteInput.setHint("Write a short field note (optional)…");
        noteInput.setHintTextColor(Color.parseColor("#7A8086"));
        noteInput.setTextColor(Color.parseColor("#E8EAED"));
        noteInput.setTextSize(14);
        noteInput.setGravity(Gravity.TOP | Gravity.START);
        noteInput.setMinLines(4);
        noteInput.setMaxLines(6);
        noteInput.setPadding(dp(12), dp(10), dp(12), dp(10));
        noteInput.setBackground(roundedBox("#202124", 14, "#29E8EAED", 1));
        noteInput.addTextChangedListener(summaryWatcher());
        col.addView(noteInput, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        Button clearBtn = makePill("Clear note", "#3C4043", "#E8EAED", 11.5f);
        clearBtn.setOnClickListener(v -> noteInput.setText(""));
        LinearLayout.LayoutParams clp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(32));
        clp.topMargin = dp(8);
        clp.gravity = Gravity.END;
        col.addView(clearBtn, clp);
        return col;
    }

    private View buildContactSection() {
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);

        Button pickBtn = makePill("Pick Existing Contact", "#3C4043", "#E8EAED", 12.5f);
        pickBtn.setOnClickListener(v -> openSingleContactPicker());
        col.addView(pickBtn, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(38)));

        contactNameInput = makeTextField("Contact name", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_WORDS);
        contactPhoneInput = makeTextField("Phone number", InputType.TYPE_CLASS_PHONE);
        contactDetailsInput = makeTextField("Role or extra detail (optional)", InputType.TYPE_CLASS_TEXT);

        TextWatcher manualWatcher = new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) {
                contactSource = "manual";
                updateSummary();
            }
            @Override public void afterTextChanged(Editable s) {}
        };
        contactNameInput.addTextChangedListener(manualWatcher);
        contactPhoneInput.addTextChangedListener(manualWatcher);
        contactDetailsInput.addTextChangedListener(summaryWatcher());

        LinearLayout.LayoutParams flp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(40));
        flp.topMargin = dp(8);
        col.addView(contactNameInput, flp);
        col.addView(contactPhoneInput, flp);
        col.addView(contactDetailsInput, flp);

        Button clearBtn = makePill("Clear contact", "#3C4043", "#E8EAED", 11.5f);
        clearBtn.setOnClickListener(v -> {
            contactNameInput.setText("");
            contactPhoneInput.setText("");
            contactDetailsInput.setText("");
            contactSource = "manual";
        });
        LinearLayout.LayoutParams clp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(32));
        clp.topMargin = dp(8);
        clp.gravity = Gravity.END;
        col.addView(clearBtn, clp);
        return col;
    }

    private View buildCameraSection() {
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);

        FrameLayout frame = new FrameLayout(this);
        frame.setBackground(roundedBox("#202124", 14, "#1FE8EAED", 1));

        previewView = new PreviewView(this);
        previewView.setVisibility(View.GONE);
        frame.addView(previewView, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(164)));

        capturedPreview = new ImageView(this);
        capturedPreview.setScaleType(ImageView.ScaleType.FIT_CENTER);
        capturedPreview.setVisibility(View.GONE);
        frame.addView(capturedPreview, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(164)));

        LinearLayout idle = new LinearLayout(this);
        idle.setOrientation(LinearLayout.VERTICAL);
        idle.setGravity(Gravity.CENTER);
        idle.setPadding(dp(12), dp(18), dp(12), dp(18));
        TextView hint = new TextView(this);
        hint.setText("Embedded CameraX preview stays inside Quick Capture.");
        hint.setTextColor(Color.parseColor("#9AA0A6"));
        hint.setTextSize(12);
        hint.setGravity(Gravity.CENTER);
        Button startCamBtn = makePill("Open In-App Camera", "#3C4043", "#E8EAED", 13);
        startCamBtn.setOnClickListener(v -> ensureCameraAndStart());
        LinearLayout.LayoutParams btnLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(38));
        btnLp.topMargin = dp(10);
        idle.addView(hint);
        idle.addView(startCamBtn, btnLp);
        cameraIdleBox = idle;
        frame.addView(idle, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(164)));

        col.addView(frame, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(164)));

        // Live CameraX controls (Flip + Shutter)
        LinearLayout liveBar = new LinearLayout(this);
        liveBar.setOrientation(LinearLayout.HORIZONTAL);
        liveBar.setGravity(Gravity.CENTER);
        liveBar.setVisibility(View.GONE);
        Button flipBtn = makePill("Flip", "#3C4043", "#E8EAED", 12.5f);
        flipBtn.setOnClickListener(v -> {
            useFrontCamera = !useFrontCamera;
            startCameraPreview();
        });
        View shutter = new View(this);
        GradientDrawable shBg = new GradientDrawable();
        shBg.setShape(GradientDrawable.OVAL);
        shBg.setColor(Color.parseColor("#E8EAED"));
        shBg.setStroke(dp(3), Color.parseColor("#5F6368"));
        shutter.setBackground(shBg);
        shutter.setContentDescription("Take photograph");
        shutter.setOnClickListener(v -> captureCameraFrame());
        LinearLayout.LayoutParams shLp = new LinearLayout.LayoutParams(dp(44), dp(44));
        shLp.setMargins(dp(20), 0, dp(20), 0);
        Button stopBtn = makePill("Stop", "#3C4043", "#9AA0A6", 12.5f);
        stopBtn.setOnClickListener(v -> stopCameraPreview());
        liveBar.addView(flipBtn, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(34)));
        liveBar.addView(shutter, shLp);
        liveBar.addView(stopBtn, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(34)));
        liveCameraBar = liveBar;
        LinearLayout.LayoutParams barLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        barLp.topMargin = dp(8);
        col.addView(liveBar, barLp);

        // Review controls (Retake + Discard)
        LinearLayout reviewBar = new LinearLayout(this);
        reviewBar.setOrientation(LinearLayout.HORIZONTAL);
        reviewBar.setGravity(Gravity.CENTER);
        reviewBar.setVisibility(View.GONE);
        Button retakeBtn = makePill("Retake", "#3C4043", "#E8EAED", 12.5f);
        retakeBtn.setOnClickListener(v -> {
            discardCapturedPhoto();
            ensureCameraAndStart();
        });
        Button discardBtn = makePill("Discard", "#3C4043", "#9AA0A6", 12.5f);
        discardBtn.setOnClickListener(v -> discardCapturedPhoto());
        LinearLayout.LayoutParams dLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(34));
        dLp.leftMargin = dp(12);
        reviewBar.addView(retakeBtn, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(34)));
        reviewBar.addView(discardBtn, dLp);
        reviewPhotoBar = reviewBar;
        col.addView(reviewBar, barLp);

        return col;
    }

    private View buildPuSection() {
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);

        TextView heading = new TextView(this);
        heading.setText("P.U. — Potential Users");
        heading.setTextColor(Color.parseColor("#E8EAED"));
        heading.setTextSize(14.5f);
        heading.setTypeface(Typeface.DEFAULT_BOLD);
        col.addView(heading);

        TextView desc = new TextView(this);
        desc.setText("Estimated potential users at this location (positive whole number). Kept separate from confirmed users and ready for future House Clusters aggregation.");
        desc.setTextColor(Color.parseColor("#9AA0A6"));
        desc.setTextSize(12);
        LinearLayout.LayoutParams dlp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        dlp.topMargin = dp(4);
        col.addView(desc, dlp);

        puInput = makeTextField("e.g. 24", InputType.TYPE_CLASS_NUMBER);
        puInput.setTypeface(Typeface.MONOSPACE);
        puInput.setTextSize(16);
        puInput.addTextChangedListener(summaryWatcher());
        LinearLayout.LayoutParams ilp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(46));
        ilp.topMargin = dp(10);
        col.addView(puInput, ilp);

        puErrorText = new TextView(this);
        puErrorText.setTextColor(Color.parseColor("#E8EAED"));
        puErrorText.setTextSize(11.5f);
        puErrorText.setVisibility(View.GONE);
        LinearLayout.LayoutParams elp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        elp.topMargin = dp(6);
        col.addView(puErrorText, elp);

        Button clearBtn = makePill("Clear P.U.", "#3C4043", "#E8EAED", 11.5f);
        clearBtn.setOnClickListener(v -> puInput.setText(""));
        LinearLayout.LayoutParams clp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(32));
        clp.topMargin = dp(10);
        clp.gravity = Gravity.END;
        col.addView(clearBtn, clp);

        return col;
    }

    private EditText makeTextField(String hint, int inputType) {
        EditText edit = new EditText(this);
        edit.setHint(hint);
        edit.setHintTextColor(Color.parseColor("#7A8086"));
        edit.setTextColor(Color.parseColor("#E8EAED"));
        edit.setTextSize(13.5f);
        edit.setSingleLine(true);
        edit.setInputType(inputType);
        edit.setPadding(dp(12), dp(8), dp(12), dp(8));
        edit.setBackground(roundedBox("#202124", 12, "#29E8EAED", 1));
        return edit;
    }

    private TextView makeLabel(String text) {
        TextView tv = new TextView(this);
        tv.setText(text);
        tv.setTextColor(Color.parseColor("#9AA0A6"));
        tv.setTextSize(11.5f);
        return tv;
    }

    private Button makePill(String text, String bgHex, String fgHex, float sp) {
        Button btn = new Button(this);
        btn.setText(text);
        btn.setAllCaps(false);
        btn.setTextColor(Color.parseColor(fgHex));
        btn.setTextSize(sp);
        btn.setPadding(dp(14), 0, dp(14), 0);
        btn.setBackground(roundedBox(bgHex, 999, null, 0));
        return btn;
    }

    private Button makeTabButton(String label, Runnable onClick) {
        Button btn = new Button(this);
        btn.setText(label);
        btn.setAllCaps(false);
        btn.setTextSize(12);
        btn.setPadding(dp(4), 0, dp(4), 0);
        btn.setOnClickListener(v -> onClick.run());
        return btn;
    }

    private TextWatcher summaryWatcher() {
        return new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) {
                updateSummary();
            }
            @Override public void afterTextChanged(Editable s) {}
        };
    }

    private void switchSection(Section next) {
        activeSection = next;
        sectionNote.setVisibility(next == Section.NOTE ? View.VISIBLE : View.GONE);
        sectionContact.setVisibility(next == Section.CONTACT ? View.VISIBLE : View.GONE);
        sectionCamera.setVisibility(next == Section.CAMERA ? View.VISIBLE : View.GONE);
        sectionPu.setVisibility(next == Section.PU ? View.VISIBLE : View.GONE);

        styleTab(tabNote, next == Section.NOTE);
        styleTab(tabContact, next == Section.CONTACT);
        styleTab(tabCamera, next == Section.CAMERA);
        styleTab(tabPu, next == Section.PU);

        if (next != Section.CAMERA) {
            stopCameraPreview();
        } else if (capturedPhotoFile != null && capturedPhotoFile.exists()) {
            showCapturedPhotoState();
        }
    }

    private void styleTab(Button btn, boolean active) {
        btn.setBackground(roundedBox(active ? "#5F6368" : "#00000000", 999, null, 0));
        btn.setTextColor(Color.parseColor(active ? "#E8EAED" : "#9AA0A6"));
    }

    private Integer parseValidatedPu() {
        String raw = puInput.getText().toString().trim();
        if (raw.isEmpty()) {
            puErrorText.setVisibility(View.GONE);
            return null;
        }
        if (!raw.matches("^\\d+$")) {
            puErrorText.setText("Enter a positive whole number (1 or greater).");
            puErrorText.setVisibility(View.VISIBLE);
            return -1;
        }
        try {
            int val = Integer.parseInt(raw);
            if (val < 1) {
                puErrorText.setText("Potential Users (P.U.) must be at least 1.");
                puErrorText.setVisibility(View.VISIBLE);
                return -1;
            }
            puErrorText.setVisibility(View.GONE);
            return val;
        } catch (NumberFormatException ex) {
            puErrorText.setText("Enter a valid whole number.");
            puErrorText.setVisibility(View.VISIBLE);
            return -1;
        }
    }

    private boolean hasContact() {
        return !contactNameInput.getText().toString().trim().isEmpty()
            || !contactPhoneInput.getText().toString().trim().isEmpty()
            || !contactDetailsInput.getText().toString().trim().isEmpty();
    }

    private void updateSummary() {
        List<String> parts = new ArrayList<>();
        if (!noteInput.getText().toString().trim().isEmpty()) parts.add("Note");
        if (hasContact()) parts.add("Contact");
        if (capturedPhotoFile != null && capturedPhotoFile.exists()) parts.add("Photo");
        Integer puVal = parseValidatedPu();
        boolean puInvalid = puVal != null && puVal < 0;
        if (puVal != null && puVal >= 1) parts.add("P.U. (" + puVal + ")");

        if (puInvalid) {
            summaryText.setText("Fix the Potential Users (P.U.) value before saving.");
            submitButton.setEnabled(false);
            submitButton.setAlpha(0.45f);
        } else if (parts.isEmpty()) {
            summaryText.setText("Add at least one item (Note, Contact, Camera, or P.U.).");
            submitButton.setEnabled(false);
            submitButton.setAlpha(0.45f);
        } else {
            summaryText.setText("Will save: " + android.text.TextUtils.join(" · ", parts));
            submitButton.setEnabled(!isSubmitting && !sessionIds.isEmpty());
            submitButton.setAlpha(submitButton.isEnabled() ? 1f : 0.45f);
        }
    }

    private void openSingleContactPicker() {
        Intent pick = new Intent(Intent.ACTION_PICK, ContactsContract.CommonDataKinds.Phone.CONTENT_URI);
        try {
            // Single-contact ACTION_PICK returns cleanly to this Activity without READ_CONTACTS permission
            startActivityForResult(pick, REQ_CONTACT_PICK);
        } catch (Exception ex) {
            showStatus("Contact picker unavailable on this device.");
        }
    }

    private void ensureCameraAndStart() {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
            != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(this, new String[]{Manifest.permission.CAMERA}, REQ_CAMERA_PERM);
            return;
        }
        startCameraPreview();
    }

    private void startCameraPreview() {
        cameraIdleBox.setVisibility(View.GONE);
        capturedPreview.setVisibility(View.GONE);
        reviewPhotoBar.setVisibility(View.GONE);
        previewView.setVisibility(View.VISIBLE);
        liveCameraBar.setVisibility(View.VISIBLE);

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
                showStatus("Embedded camera unavailable: " + ex.getMessage());
                stopCameraPreview();
            }
        }, ContextCompat.getMainExecutor(this));
    }

    private void stopCameraPreview() {
        if (cameraProvider != null) {
            try {
                cameraProvider.unbindAll();
            } catch (Exception ignored) {
            }
        }
        previewView.setVisibility(View.GONE);
        liveCameraBar.setVisibility(View.GONE);
        if (capturedPhotoFile != null && capturedPhotoFile.exists()) {
            showCapturedPhotoState();
        } else {
            capturedPreview.setVisibility(View.GONE);
            reviewPhotoBar.setVisibility(View.GONE);
            cameraIdleBox.setVisibility(View.VISIBLE);
        }
    }

    private void showCapturedPhotoState() {
        if (capturedPhotoFile == null || !capturedPhotoFile.exists()) return;
        Bitmap bmp = BitmapFactory.decodeFile(capturedPhotoFile.getAbsolutePath());
        if (bmp != null) capturedPreview.setImageBitmap(bmp);
        cameraIdleBox.setVisibility(View.GONE);
        previewView.setVisibility(View.GONE);
        liveCameraBar.setVisibility(View.GONE);
        capturedPreview.setVisibility(View.VISIBLE);
        reviewPhotoBar.setVisibility(View.VISIBLE);
    }

    private void captureCameraFrame() {
        if (imageCapture == null) return;
        File dir = new File(getFilesDir(), "quick_capture");
        if (!dir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
        }
        long now = System.currentTimeMillis();
        File target = new File(dir, "qc_" + now + "_" + UUID.randomUUID().toString().substring(0, 6) + ".jpg");
        ImageCapture.OutputFileOptions opts = new ImageCapture.OutputFileOptions.Builder(target).build();
        imageCapture.takePicture(opts, cameraExecutor, new ImageCapture.OnImageSavedCallback() {
            @Override
            public void onImageSaved(@NonNull ImageCapture.OutputFileResults output) {
                downscaleExif(target, 1280, 82);
                capturedPhotoFile = target;
                capturedPhotoAtMs = now;
                runOnUiThread(() -> {
                    stopCameraPreview();
                    showCapturedPhotoState();
                    updateSummary();
                });
            }

            @Override
            public void onError(@NonNull ImageCaptureException exception) {
                runOnUiThread(() -> showStatus("Photo capture failed: " + exception.getMessage()));
            }
        });
    }

    private void downscaleExif(File file, int maxDim, int quality) {
        try {
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(file.getAbsolutePath(), bounds);
            int sample = 1;
            while (bounds.outWidth / sample > maxDim || bounds.outHeight / sample > maxDim) {
                sample *= 2;
            }
            BitmapFactory.Options dec = new BitmapFactory.Options();
            dec.inSampleSize = sample;
            Bitmap bmp = BitmapFactory.decodeFile(file.getAbsolutePath(), dec);
            if (bmp == null) return;

            int rotation = 0;
            try {
                ExifInterface exif = new ExifInterface(file.getAbsolutePath());
                int orientation = exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL);
                if (orientation == ExifInterface.ORIENTATION_ROTATE_90) rotation = 90;
                else if (orientation == ExifInterface.ORIENTATION_ROTATE_180) rotation = 180;
                else if (orientation == ExifInterface.ORIENTATION_ROTATE_270) rotation = 270;
            } catch (Exception ignored) {}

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
        } catch (Exception ignored) {}
    }

    private void discardCapturedPhoto() {
        if (capturedPhotoFile != null && capturedPhotoFile.exists() && !submittedSuccessfully) {
            //noinspection ResultOfMethodCallIgnored
            capturedPhotoFile.delete();
        }
        capturedPhotoFile = null;
        capturedPhotoAtMs = 0L;
        capturedPreview.setImageDrawable(null);
        capturedPreview.setVisibility(View.GONE);
        reviewPhotoBar.setVisibility(View.GONE);
        cameraIdleBox.setVisibility(View.VISIBLE);
        updateSummary();
    }

    private void handleSubmit() {
        if (isSubmitting) return;
        statusText.setVisibility(View.GONE);

        if (sessionIds.isEmpty()) {
            showStatus("No active session enabled for Quick Capture.");
            return;
        }
        if (sessionSpinner != null) {
            int pos = sessionSpinner.getSelectedItemPosition();
            if (pos >= 0 && pos < sessionIds.size()) {
                selectedSessionId = sessionIds.get(pos);
            }
        }
        Integer puVal = parseValidatedPu();
        if (puVal != null && puVal < 0) {
            showStatus("Enter a valid positive whole number for P.U.");
            return;
        }
        if (noteInput.getText().toString().trim().isEmpty()
            && !hasContact()
            && (capturedPhotoFile == null || !capturedPhotoFile.exists())
            && puVal == null) {
            showStatus("Add a note, contact, photograph, or P.U. count before submitting.");
            return;
        }

        if (ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED
            && ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(this, new String[]{Manifest.permission.ACCESS_FINE_LOCATION}, REQ_LOCATION_PERM);
            return;
        }

        acquireFreshLocationAndSave(puVal);
    }

    private void acquireFreshLocationAndSave(Integer puVal) {
        isSubmitting = true;
        submitButton.setEnabled(false);
        submitButton.setText("Acquiring GPS…");
        showStatus("Obtaining genuine device location…");

        if (locationManager == null) {
            failSubmission("Location services unavailable on this device.");
            return;
        }

        // Only reuse a genuinely fresh reading (< 20s old), never a stale fix.
        Location freshest = null;
        long now = System.currentTimeMillis();
        String[] providers = new String[]{LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER};
        for (String provider : providers) {
            try {
                Location last = locationManager.getLastKnownLocation(provider);
                if (last != null && (now - last.getTime()) <= MAX_RECENT_FIX_AGE_MS) {
                    if (freshest == null || last.getAccuracy() < freshest.getAccuracy()) {
                        freshest = last;
                    }
                }
            } catch (SecurityException | IllegalArgumentException ignored) {}
        }

        if (freshest != null) {
            commitCaptureRecord(freshest, puVal);
            return;
        }

        boolean anyEnabled = false;
        activeLocationListener = new LocationListener() {
            @Override
            public void onLocationChanged(@NonNull Location location) {
                cancelLocationUpdates();
                commitCaptureRecord(location, puVal);
            }
            @Override public void onProviderEnabled(@NonNull String provider) {}
            @Override public void onProviderDisabled(@NonNull String provider) {}
        };

        for (String provider : providers) {
            try {
                if (locationManager.isProviderEnabled(provider)) {
                    locationManager.requestLocationUpdates(provider, 0L, 0f, activeLocationListener, Looper.getMainLooper());
                    anyEnabled = true;
                }
            } catch (SecurityException | IllegalArgumentException ignored) {}
        }

        if (!anyEnabled) {
            cancelLocationUpdates();
            failSubmission("GPS/Location services are disabled. Enable location and retry.");
            return;
        }

        gpsTimeoutRunnable = () -> {
            cancelLocationUpdates();
            failSubmission("Could not acquire a fresh GPS fix in time. Try again.");
        };
        mainHandler.postDelayed(gpsTimeoutRunnable, GPS_TIMEOUT_MS);
    }

    private void commitCaptureRecord(Location location, Integer puVal) {
        try {
            long now = System.currentTimeMillis();
            String pinId = "quick-capture-" + now + "-" + UUID.randomUUID().toString().substring(0, 6);
            JSONObject entry = new JSONObject();
            entry.put("id", pinId);
            entry.put("sessionId", selectedSessionId);
            entry.put("latitude", location.getLatitude());
            entry.put("longitude", location.getLongitude());
            if (location.hasAccuracy()) {
                entry.put("accuracyMeters", location.getAccuracy());
            }
            entry.put("createdAt", now);

            String note = noteInput.getText().toString().trim();
            if (!note.isEmpty()) entry.put("note", note);

            if (hasContact()) {
                JSONObject contact = new JSONObject();
                contact.put("name", contactNameInput.getText().toString().trim());
                contact.put("phone", contactPhoneInput.getText().toString().trim());
                String details = contactDetailsInput.getText().toString().trim();
                if (!details.isEmpty()) contact.put("details", details);
                contact.put("source", contactSource);
                entry.put("contact", contact);
            }

            if (capturedPhotoFile != null && capturedPhotoFile.exists()) {
                entry.put("photoPath", capturedPhotoFile.getAbsolutePath());
                entry.put("photoMimeType", "image/jpeg");
                entry.put("photoByteSize", capturedPhotoFile.length());
                entry.put("photoCapturedAt", capturedPhotoAtMs > 0 ? capturedPhotoAtMs : now);
            }

            if (puVal != null && puVal >= 1) {
                entry.put("potentialUsers", puVal);
                entry.put("puObservationId", "pu-" + pinId);
            }

            FieldIQuickCaptureStore.enqueue(this, entry);
            submittedSuccessfully = true;

            Toast.makeText(this, "FIELD-I: Saved locally", Toast.LENGTH_SHORT).show();
            showStatus("Saved locally · Returning to previous app…");
            submitButton.setText("Saved");

            // Return user directly to their previous application — NEVER launch MainActivity!
            mainHandler.postDelayed(this::finish, 320);
        } catch (Exception ex) {
            failSubmission("Failed to save capture locally: " + ex.getMessage());
        }
    }

    private void failSubmission(String message) {
        isSubmitting = false;
        submitButton.setText("Save Field Pin");
        submitButton.setEnabled(true);
        showStatus(message);
    }

    private void showStatus(String msg) {
        statusText.setText(msg);
        statusText.setVisibility(View.VISIBLE);
    }

    private void cancelLocationUpdates() {
        if (gpsTimeoutRunnable != null) {
            mainHandler.removeCallbacks(gpsTimeoutRunnable);
            gpsTimeoutRunnable = null;
        }
        if (locationManager != null && activeLocationListener != null) {
            try {
                locationManager.removeUpdates(activeLocationListener);
            } catch (Exception ignored) {}
            activeLocationListener = null;
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_CONTACT_PICK && resultCode == Activity.RESULT_OK && data != null) {
            Uri uri = data.getData();
            if (uri == null) return;
            String[] projection = new String[]{
                ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
                ContactsContract.CommonDataKinds.Phone.NUMBER
            };
            try (Cursor cursor = getContentResolver().query(uri, projection, null, null, null)) {
                if (cursor != null && cursor.moveToFirst()) {
                    int nameIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME);
                    int numIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER);
                    String name = nameIdx >= 0 && cursor.getString(nameIdx) != null ? cursor.getString(nameIdx).trim() : "";
                    String phone = numIdx >= 0 && cursor.getString(numIdx) != null ? cursor.getString(numIdx).trim() : "";
                    contactNameInput.setText(name);
                    contactPhoneInput.setText(phone);
                    contactSource = "device-picker";
                    updateSummary();
                }
            } catch (Exception ex) {
                showStatus("Could not read selected contact.");
            }
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, @NonNull String[] permissions, @NonNull int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_CAMERA_PERM) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                startCameraPreview();
            } else {
                showStatus("Camera permission denied. Other capture sections remain available.");
            }
        } else if (requestCode == REQ_LOCATION_PERM) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                Integer puVal = parseValidatedPu();
                if (puVal == null || puVal >= 1) {
                    acquireFreshLocationAndSave(puVal);
                }
            } else {
                showStatus("Location permission is required to save a georeferenced pin.");
            }
        }
    }

    @Override
    protected void onDestroy() {
        cancelLocationUpdates();
        if (cameraProvider != null) {
            try {
                cameraProvider.unbindAll();
            } catch (Exception ignored) {}
        }
        if (cameraExecutor != null) {
            cameraExecutor.shutdown();
        }
        if (!submittedSuccessfully && capturedPhotoFile != null && capturedPhotoFile.exists()) {
            //noinspection ResultOfMethodCallIgnored
            capturedPhotoFile.delete();
        }
        super.onDestroy();
    }
}
