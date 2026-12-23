// BetterArtifacts review kit, Unity side: Tools > Review Kit > Review Notes, a window for people without an agent.
// Notes: open the feedback files reviewers sent, click a note to select what it's about, tick it, answer it, write the
// reply files, apply the pick. Send to review: pictures of the scene as versions, made into one page. What it works with is in
// ReviewNotes.cs, and the applying is ReviewKitBridge's. Editor only: nothing ships in a build, nothing is uploaded.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEngine;
using Json = ReviewKitBridge.Json;
using Map = System.Collections.Generic.Dictionary<string, object>;
using Note = ReviewNotes.Note;

public class ReviewNotesWindow : EditorWindow
{
    const int KeepPages = 30;
    const double LookEvery = 3;
    const string FeedbackEnd = ".feedback.json";
    static readonly string[] Tabs = { "Notes", "Send to review" };
    static readonly string[] Views = { "What the camera sees", "What I see in the Scene view" };

    class Version { public string name = "", file = "", scene = ""; public int width = 1, height = 1; public Map parts = new Map(); public Texture2D thumb; }
    class Answer { public bool done; public string text = ""; }

    // kept in ReviewKit/notes.json, so nothing is lost when the editor closes or scripts compile
    List<string> files = new List<string>();
    readonly Dictionary<string, Answer> answers = new Dictionary<string, Answer>();
    readonly List<Version> versions = new List<Version>();
    string title = "", question = "";
    int round = 1;
    Map pages = new Map();

    List<Map> docs = new List<Map>();
    List<Note> notes = new List<Note>();
    List<ReviewNotes.PickLine> picks = new List<ReviewNotes.PickLine>();
    List<string> fresh = new List<string>(); // feedback in ReviewKit/ that isn't open yet
    readonly Dictionary<string, (DateTime when, string key)> read = new Dictionary<string, (DateTime, string)>(); // the round of each file, read once: they can be big
    int at = -1, tab, view;
    bool hideDone;
    string status = "", sendStatus = "", madePage = "", waitingFor;
    double nextLook, waitingSince;
    Vector2 listScroll, versionScroll;
    ReviewNotes.PickLine applying;
    List<(string src, string was, string now, string why)> changes;
    Texture2D dot;
    Action pressed;

    static string Home => Path.Combine(ReviewKitBridge.ProjectRoot, "ReviewKit");
    static string StateFile => Path.Combine(Home, "notes.json");

    [MenuItem("Tools/Review Kit/Review Notes", false, 0)]
    static void Open()
    {
        var w = GetWindow<ReviewNotesWindow>("Review");
        w.minSize = new Vector2(280, 320);
        w.Show();
    }

    void OnEnable() { ReadState(); Look(); EditorApplication.update += Tick; }
    void OnDisable()
    {
        EditorApplication.update -= Tick;
        foreach (var v in versions) if (v.thumb != null) DestroyImmediate(v.thumb);
        if (dot != null) DestroyImmediate(dot);
    }

    void Tick()
    {
        if (waitingFor != null) FinishPlayPicture();
        if (EditorApplication.timeSinceStartup < nextLook) return;
        nextLook = EditorApplication.timeSinceStartup + LookEvery;
        var n = fresh.Count;
        Look();
        if (fresh.Count != n) Repaint();
    }

    /// A button's work waits until the window is drawn: what it changes would upset a layout half way.
    void Do(Action work) => pressed = work;

    /// Runs it and shows what went wrong, if anything did, on the tab the person is looking at.
    void Run(Action work)
    {
        try { work(); }
        catch (ReviewProblem p) { Tell(p.Message); }
        catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { Tell(e.Message); }
        Repaint();
    }
    void Tell(string text) { if (tab == 0) status = text; else sendStatus = text; }

    // =====================================================================================================
    // What is kept: ReviewKit/notes.json, the same file as the Godot add-on's
    // =====================================================================================================

    void ReadState()
    {
        Map kept = null;
        try { if (File.Exists(StateFile)) kept = Json.Parse(File.ReadAllText(StateFile)) as Map; }
        catch (Exception e) when (e is FormatException || e is IOException) { } // start over: the feedback files are still there
        if (kept == null) return;
        string S(Map m, string k) => ReviewNotes.Str(ReviewNotes.Get(m, k));
        int I(Map m, string k, int or) => ReviewNotes.Get(m, k) is double d ? (int)d : or;
        title = S(kept, "title"); question = S(kept, "question"); round = Mathf.Max(1, I(kept, "round", 1));
        pages = ReviewNotes.MapOf(ReviewNotes.Get(kept, "pages"));
        answers.Clear(); versions.Clear();
        foreach (var kv in ReviewNotes.MapOf(ReviewNotes.Get(kept, "answers")))
            if (kv.Value is Map a) answers[kv.Key] = new Answer { done = ReviewNotes.Get(a, "done") is true, text = S(a, "text") };
        foreach (var v in (ReviewNotes.Get(kept, "versions") as List<object> ?? new List<object>()).OfType<Map>().Where(v => File.Exists(S(v, "file"))))
        {
            var size = ReviewNotes.Get(v, "size") as List<object>;
            if (size == null || size.Count != 2 || !(size[0] is double w) || !(size[1] is double h)) continue;
            versions.Add(new Version { name = S(v, "name"), file = S(v, "file"), scene = S(v, "scene"), width = (int)w, height = (int)h, parts = ReviewNotes.MapOf(ReviewNotes.Get(v, "parts")) });
        }
        files = (ReviewNotes.Get(kept, "files") as List<object> ?? new List<object>()).OfType<string>().Where(File.Exists).ToList();
        try { if (files.Count > 0) Take(ReviewNotes.ReadFiles(files)); } catch (ReviewProblem) { files.Clear(); }
    }

    void Keep()
    {
        var state = new Map
        {
            ["files"] = files.Cast<object>().ToList(), ["title"] = title, ["question"] = question, ["round"] = round, ["pages"] = pages,
            ["answers"] = answers.ToDictionary(kv => kv.Key, kv => (object)new Map { ["done"] = kv.Value.done, ["text"] = kv.Value.text }),
            ["versions"] = versions.Select(v => (object)new Map { ["name"] = v.name, ["file"] = v.file, ["scene"] = v.scene, ["size"] = new List<object> { v.width, v.height }, ["parts"] = v.parts }).ToList(),
        };
        Directory.CreateDirectory(Home);
        File.WriteAllText(StateFile, Json.Write(state, pretty: true));
    }

    // =====================================================================================================
    // Notes: opening
    // =====================================================================================================

    /// Every sent feedback file in ReviewKit/ that isn't in the list yet, of the round that came last.
    void Look()
    {
        var byRound = new Dictionary<string, List<string>>();
        string newest = null;
        var latest = DateTime.MinValue;
        foreach (var path in Directory.Exists(Home) ? Directory.GetFiles(Home, "*.json", SearchOption.AllDirectories).OrderBy(p => p, StringComparer.Ordinal) : Enumerable.Empty<string>())
        {
            var inDb = Path.GetDirectoryName(path).Replace('\\', '/').EndsWith("/db/feedback"); // what tools/serve.mjs saves has shorter names
            if (files.Contains(path) || !(path.EndsWith(FeedbackEnd) || inDb)) continue;
            var when = File.GetLastWriteTimeUtc(path);
            if (!read.TryGetValue(path, out var r) || r.when != when) read[path] = r = (when, KeyOf(path));
            var key = r.key;
            if (key == null) continue;
            if (!byRound.TryGetValue(key, out var list)) byRound[key] = list = new List<string>();
            list.Add(path);
            if (when < latest) continue;
            latest = when; newest = key;
        }
        fresh = newest == null ? new List<string>() : byRound[newest];
    }

    static string KeyOf(string path)
    {
        try
        {
            var doc = ReviewNotes.FeedbackOf(File.ReadAllText(path), path);
            return ReviewNotes.Str(ReviewNotes.Get(doc, "status")) == "draft" ? null : ReviewNotes.RoundKey(doc);
        }
        catch (Exception e) when (e is ReviewProblem || e is IOException) { return null; }
    }

    void Browse()
    {
        var downloads = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");
        var path = EditorUtility.OpenFilePanel("Open feedback", Directory.Exists(downloads) ? downloads : Home, "json");
        if (!string.IsNullOrEmpty(path)) OpenFiles(new[] { path });
    }

    /// Files of the round that is open join it, so one reviewer after another can be added; files of another round take its place.
    void OpenFiles(IEnumerable<string> paths)
    {
        var more = paths.Select(Path.GetFullPath).ToList();
        var read = ReviewNotes.ReadFiles(more);
        if (docs.Count > 0 && ReviewNotes.RoundKey(docs[0]) == ReviewNotes.RoundKey(read[0]))
        {
            var all = files.Where(File.Exists).Union(more).ToList();
            try { read = ReviewNotes.ReadFiles(all); more = all; }
            catch (ReviewProblem) { } // a merged file and one it doesn't have: what you opened now takes the place of the rest
        }
        Take(read);
        files = more;
        status = "";
        // the next page you make is the round after the one these notes are about
        if (ReviewNotes.ReviewId(title) == ReviewNotes.Str(ReviewNotes.Get(docs[0], "review")) && round == ReviewNotes.RoundOf(docs[0])) round++;
        Keep();
        Look();
    }

    void Take(List<Map> these)
    {
        docs = these; notes = ReviewNotes.NotesOf(docs); picks = ReviewNotes.PicksOf(docs); at = -1; applying = null;
        if (!(ReviewNotes.Get(pages, ReviewNotes.RoundKey(docs[0])) is Map page)) return;
        foreach (var n in notes.Where(n => n.place == "" && n.option != "")) // a picture this window took: it kept where each thing was
        {
            var from = ReviewNotes.Str(ReviewNotes.Get(ReviewNotes.MapOf(ReviewNotes.Get(ReviewNotes.MapOf(ReviewNotes.Get(docs[n.doc], "options")), n.option)), "from"));
            n.place = ReviewNotes.ThingAt(page, from != "" ? from : n.option, n.at);
        }
    }

    // =====================================================================================================
    // Notes: the list
    // =====================================================================================================

    void OnGUI()
    {
        tab = GUILayout.Toolbar(tab, Tabs);
        EditorGUILayout.Space();
        if (tab == 0) NotesTab(); else SendTab();
        Drop();
        if (pressed == null) return;
        var work = pressed;
        pressed = null;
        GUI.FocusControl(null); // else a text field keeps showing what was typed for the note before
        Run(work);
    }

    // Files dropped anywhere on the window: feedback on the first tab, pictures on the second.
    void Drop()
    {
        var e = Event.current;
        if ((e.type != EventType.DragUpdated && e.type != EventType.DragPerform) || DragAndDrop.paths == null || DragAndDrop.paths.Length == 0) return;
        DragAndDrop.visualMode = DragAndDropVisualMode.Copy;
        if (e.type == EventType.DragPerform)
        {
            DragAndDrop.AcceptDrag();
            var paths = DragAndDrop.paths.ToArray();
            Do(() => { if (tab == 0) OpenFiles(paths); else AddPictures(paths); });
        }
        e.Use();
    }

    static GUIContent Tip(string text, string tip) => new GUIContent(text, tip);
    static void Say(string text) { if (!string.IsNullOrEmpty(text)) EditorGUILayout.LabelField(text, EditorStyles.wordWrappedLabel); }
    static string S(int n, string one) => n + " " + one + (n == 1 ? "" : "s");

    bool Done(Note n) => answers.TryGetValue(n.key, out var a) ? a.done : n.resolved;
    string AnswerText(Note n) => answers.TryGetValue(n.key, out var a) ? a.text : "";
    void SetAnswer(Note n, bool done, string text) { answers[n.key] = new Answer { done = done, text = text ?? "" }; Keep(); }

    void NotesTab()
    {
        if (GUILayout.Button(Tip("Open feedback...", "A .feedback.json file a reviewer sent you. You can also drop several on this window"))) Do(Browse);
        if (fresh.Count > 0 && GUILayout.Button(Tip($"Open the new feedback ({S(fresh.Count, "file")})", "Feedback that came into the ReviewKit folder"))) Do(() => OpenFiles(fresh.ToList()));
        if (docs.Count == 0)
        {
            Say(status != "" ? status : "When a reviewer presses Send on a review page, they get a feedback file. Open it here, or drop it on this window.");
            return;
        }
        var who = docs.SelectMany(d => ReviewNotes.Get(d, "reviewers") is List<object> l ? l : new List<object> { ReviewNotes.Get(d, "reviewer") }).Select(ReviewNotes.OneLine).Where(x => x != "").Distinct().ToList();
        var name = ReviewNotes.OneLine(ReviewNotes.Get(docs[0], "title"));
        Say($"{(name != "" ? name : ReviewNotes.Str(ReviewNotes.Get(docs[0], "review")))}, round {ReviewNotes.RoundOf(docs[0])}{(who.Count > 0 ? ", from " + string.Join(", ", who) : "")}. {S(notes.Count, "note")}.");
        foreach (var p in picks.ToList())
        {
            EditorGUILayout.BeginHorizontal();
            Say($"{(p.who != "" ? p.who + " picked" : "Picked")}: {p.label}");
            if (p.values && applying == null && GUILayout.Button(Tip("Apply...", "Shows what would change in the project, then writes it"), GUILayout.Width(70))) Do(() => StartApply(p));
            EditorGUILayout.EndHorizontal();
        }
        if (applying != null) { ApplyBox(); return; }

        hideDone = EditorGUILayout.ToggleLeft("Hide the ones that are done", hideDone);
        listScroll = EditorGUILayout.BeginScrollView(listScroll, GUILayout.ExpandHeight(true));
        string group = null;
        var showing = -1;
        for (var i = 0; i < notes.Count; i++)
        {
            var n = notes[i];
            var done = Done(n);
            if (hideDone && done) continue;
            if (n.option != group) { group = n.option; EditorGUILayout.LabelField(n.option != "" ? "On " + n.label : "On the whole round", EditorStyles.boldLabel); }
            EditorGUILayout.BeginHorizontal(i == at ? EditorStyles.helpBox : GUIStyle.none);
            var ticked = GUILayout.Toggle(done, Tip("", "Done"), GUILayout.Width(18));
            if (ticked != done) SetAnswer(n, ticked, AnswerText(n));
            var was = GUI.color;
            GUI.color = ReviewNotes.ColorOf(n.meaning);
            GUILayout.Label(Dot(), GUILayout.Width(14));
            GUI.color = was;
            if (GUILayout.Button(Tip($"{(n.who != "" ? n.who + ": " : "")}{n.title}{(n.priority != "" ? $" ({n.priority} priority)" : "")}", n.title), EditorStyles.label)) showing = i;
            EditorGUILayout.EndHorizontal();
        }
        EditorGUILayout.EndScrollView();
        if (at >= 0) Detail(notes[at]);
        if (GUILayout.Button(Tip("Write replies", "Saves a reply file for each reviewer. They open it on their page to see your answers"))) Do(WriteReplies);
        Say(status);
        if (showing >= 0) Do(() => { at = showing; status = notes[at].place != "" ? ReviewNotes.Show(notes[at].place) ?? "" : ""; });
    }

    void Detail(Note n)
    {
        EditorGUILayout.Space();
        Say(n.title);
        var facts = new List<string> { ReviewNotes.WordOf(n.meaning) };
        if (n.priority != "") facts.Add(n.priority + " priority");
        facts.AddRange(n.tags);
        if (n.time != "") facts.Add("at " + n.time);
        if (n.also.Count > 0) facts.Add("also on " + string.Join(", ", n.also.Select(o => ReviewNotes.LabelOf(docs[n.doc], o))));
        Say(string.Join(", ", facts) + (n.who != "" ? $". From {n.who}." : "."));
        foreach (var r in n.replies) Say($"{(r.who != "" ? r.who : "Reply")}: {r.text}");
        EditorGUILayout.LabelField(n.place != "" ? ReviewKitBridge.Dec(n.place) : "This note doesn't say what in the project it's about.", EditorStyles.wordWrappedMiniLabel);
        if (n.place != "" && GUILayout.Button(Tip("Show it", "Selects what this note is about"))) Do(() => status = ReviewNotes.Show(n.place) ?? "");
        var done = EditorGUILayout.ToggleLeft("Done", Done(n));
        var text = EditorGUILayout.TextField(Tip("Answer", "If you want to say something"), AnswerText(n));
        if (done != Done(n) || text != AnswerText(n)) SetAnswer(n, done, text);
    }

    Texture2D Dot()
    {
        if (dot != null) return dot;
        const int px = 10;
        dot = new Texture2D(px, px, TextureFormat.RGBA32, false) { hideFlags = HideFlags.HideAndDontSave };
        for (var y = 0; y < px; y++)
            for (var x = 0; x < px; x++)
            {
                float dx = x - (px - 1) / 2f, dy = y - (px - 1) / 2f;
                dot.SetPixel(x, y, new Color(1, 1, 1, Mathf.Clamp(px / 2f - (float)Math.Sqrt(dx * dx + dy * dy), 0f, 1f)));
            }
        dot.Apply();
        return dot;
    }

    void WriteReplies()
    {
        var replies = ReviewNotes.ReplyDocs(docs, notes.Where(n => answers.ContainsKey(n.key)).Select(n => (n, ReviewNotes.AnswerOf(answers[n.key].done, answers[n.key].text))));
        if (replies.Count == 0) throw new ReviewProblem("Tick a note as done or write an answer first.");
        var folder = Path.Combine(Home, "replies");
        Directory.CreateDirectory(folder);
        foreach (var r in replies) File.WriteAllText(Path.Combine(folder, r.name), Json.Write(r.doc, pretty: true));
        status = replies.Count == 1
            ? $"{replies[0].name} is in ReviewKit/replies. Send it back: they drop it on their review page (or use its ··· menu, Open a feedback file) and see your answers."
            : $"{replies.Count} reply files are in ReviewKit/replies. Send each reviewer theirs: they drop it on their review page (or use its ··· menu, Open a feedback file) and see your answers.";
        EditorUtility.RevealInFinder(Path.Combine(folder, replies[0].name));
    }

    // =====================================================================================================
    // Notes: applying the pick
    // =====================================================================================================

    void StartApply(ReviewNotes.PickLine p)
    {
        var pick = new ReviewKitBridge.Pick();
        var why = ReviewKitBridge.ReadPick(Json.Write(docs[p.doc]), pick);
        if (why != null) throw new ReviewProblem(why.Substring(0, 1).ToUpperInvariant() + why.Substring(1));
        changes = ReviewKitBridge.Preview(pick.values);
        changes.AddRange(pick.noSrc.Select(x => (x, (string)null, (string)null, "The page didn't say where this value lives.")));
        applying = p;
        status = "";
    }

    void ApplyBox()
    {
        var some = changes.Any(c => c.why == null && c.was != c.now);
        Say(some ? $"{applying.label} would change these. One Undo takes it back." : "Nothing would change.");
        listScroll = EditorGUILayout.BeginScrollView(listScroll, GUILayout.ExpandHeight(true));
        foreach (var c in changes)
        {
            var src = ReviewKitBridge.Dec(c.src);
            var hash = src.IndexOf('#');
            EditorGUILayout.LabelField(Tip(hash < 0 ? src : Path.GetFileName(src.Substring(0, hash)) + src.Substring(hash), src), EditorStyles.boldLabel);
            Say(c.why != null ? "Left as it is. " + c.why : c.was == c.now ? $"{c.was} already" : $"{c.was}  →  {c.now}");
        }
        EditorGUILayout.EndScrollView();
        EditorGUILayout.BeginHorizontal();
        if (GUILayout.Button("Cancel")) Do(() => applying = null);
        EditorGUI.BeginDisabledGroup(!some);
        if (GUILayout.Button("Apply")) Do(Apply);
        EditorGUI.EndDisabledGroup();
        EditorGUILayout.EndHorizontal();
    }

    void Apply()
    {
        var p = applying;
        applying = null;
        var r = ReviewKitBridge.ApplyFeedback(Json.Write(docs[p.doc]), ask: false);
        if (!(r["ok"] is true)) throw new ReviewProblem(ReviewNotes.Str(r["error"]));
        var n = changes.Count(c => c.why == null && c.was != c.now);
        status = $"{p.label} is in the project: {S(n, "value")} changed.";
        var left = changes.Where(c => c.why != null).ToList();
        if (left.Count > 0) status += $" {left.Count} left as they were: " + string.Join(" ", left.Select(c => $"{ReviewKitBridge.Dec(c.src)}: {c.why}"));
        if (UnityEngine.SceneManagement.SceneManager.GetActiveScene().isDirty) status += " Save the scene to keep the values in it.";
    }

    // =====================================================================================================
    // Send to review
    // =====================================================================================================

    void SendTab()
    {
        Say("Take a picture, change something, take another. The first one is Today, the others are what you propose.");
        if (!EditorApplication.isPlaying) view = EditorGUILayout.Popup(view, Views);
        EditorGUILayout.BeginHorizontal();
        if (GUILayout.Button(Tip("Take a picture", EditorApplication.isPlaying ? "Adds the Game view, as it is now, as a version" : "Adds the open scene, as it is now, as a version"))) Do(TakePicture);
        if (GUILayout.Button(Tip("Add pictures...", "Adds a picture file as a version. You can also drop several on this window"))) Do(BrowsePicture);
        EditorGUILayout.EndHorizontal();
        versionScroll = EditorGUILayout.BeginScrollView(versionScroll, GUILayout.ExpandHeight(true));
        int up = -1, off = -1;
        for (var i = 0; i < versions.Count; i++)
        {
            var v = versions[i];
            EditorGUILayout.BeginHorizontal();
            GUILayout.Label(Thumb(v), GUILayout.Width(84), GUILayout.Height(48));
            var name = EditorGUILayout.TextField(v.name);
            if (name != v.name) { v.name = name; Keep(); }
            if (i > 0 && GUILayout.Button(Tip("Up", "Moves it up. The first one is Today"), GUILayout.Width(32))) up = i;
            if (GUILayout.Button(Tip("Remove", "Takes it off the list. The picture stays in its folder"), GUILayout.Width(64))) off = i;
            EditorGUILayout.EndHorizontal();
        }
        EditorGUILayout.EndScrollView();
        if (up > 0) Do(() => { var v = versions[up]; versions.RemoveAt(up); versions.Insert(up - 1, v); Keep(); });
        if (off >= 0) Do(() => { if (versions[off].thumb != null) DestroyImmediate(versions[off].thumb); versions.RemoveAt(off); Keep(); });

        var t = EditorGUILayout.TextField(Tip("Title", "Like Health bar"), title);
        var q = EditorGUILayout.TextField(Tip("Question", "What do you want to know?"), question);
        var r = Mathf.Max(1, EditorGUILayout.IntField("Round", round));
        if (t != title || q != question || r != round) { title = t; question = q; round = r; Keep(); }
        EditorGUILayout.BeginHorizontal();
        EditorGUI.BeginDisabledGroup(versions.Count == 0);
        if (GUILayout.Button(Tip("Make the page", "One HTML file with these versions. It opens in your browser; send it to anyone"))) Do(MakePage);
        EditorGUI.EndDisabledGroup();
        if (madePage != "" && GUILayout.Button(Tip("Show the file", "Opens the folder the page is in"))) EditorUtility.RevealInFinder(madePage);
        EditorGUILayout.EndHorizontal();
        Say(sendStatus);
    }

    static Texture2D Read(string file)
    {
        var tex = new Texture2D(2, 2, TextureFormat.RGBA32, false) { hideFlags = HideFlags.HideAndDontSave };
        if (File.Exists(file) && tex.LoadImage(File.ReadAllBytes(file))) return tex;
        DestroyImmediate(tex);
        return null;
    }
    static Texture2D Thumb(Version v) => v.thumb != null ? v.thumb : v.thumb = Read(v.file);

    void BrowsePicture()
    {
        var path = EditorUtility.OpenFilePanel("Add a picture", "", "png,jpg,jpeg");
        if (!string.IsNullOrEmpty(path)) AddPictures(new[] { path });
    }

    void AddPictures(string[] paths)
    {
        foreach (var path in paths)
        {
            var tex = Read(path);
            if (tex == null) throw new ReviewProblem($"{Path.GetFileName(path)} can't be read. Use a .png or .jpg picture.");
            Add(new Version { name = Path.GetFileNameWithoutExtension(path), file = Path.GetFullPath(path), width = tex.width, height = tex.height, thumb = tex });
        }
        sendStatus = "";
    }

    void Add(Version v)
    {
        if (versions.Count == 0) v.name = "Today";
        else if (v.name == "") v.name = "Version " + (versions.Count + 1);
        if (title == "" && v.scene != "") title = ObjectNames.NicifyVariableName(Path.GetFileNameWithoutExtension(v.scene));
        versions.Add(v);
        Keep();
    }

    static string NewPicture()
    {
        var dir = Path.Combine(Home, "versions");
        Directory.CreateDirectory(dir);
        var id = DateTime.Now.ToString("yyyyMMdd-HHmmss", System.Globalization.CultureInfo.InvariantCulture);
        while (File.Exists(Path.Combine(dir, id + ".png"))) id += "b";
        return Path.Combine(dir, id + ".png");
    }

    void TakePicture()
    {
        var file = NewPicture();
        if (EditorApplication.isPlaying) // the Game view with everything on it; the file lands a frame later
        {
            ScreenCapture.CaptureScreenshot(file);
            waitingFor = file; waitingSince = EditorApplication.timeSinceStartup; sendStatus = "Taking a picture...";
            return;
        }
        Camera cam;
        int w, h;
        if (view == 1)
        {
            if (SceneView.lastActiveSceneView == null) throw new ReviewProblem("Open the Scene view first.");
            cam = SceneView.lastActiveSceneView.camera;
            w = cam.pixelWidth; h = cam.pixelHeight;
        }
        else
        {
            cam = Camera.main;
            if (cam == null) cam = ReviewKitBridge.AllSceneObjects().Select(g => g.GetComponent<Camera>()).FirstOrDefault(c => c != null);
            if (cam == null) throw new ReviewProblem("There is no camera in the open scene. Choose \"What I see in the Scene view\", or press Play first.");
            var size = Handles.GetMainGameViewSize();
            w = (int)size.x; h = (int)size.y;
        }
        if (w < 16 || h < 16) { w = 1280; h = 720; }
        var parts = ReviewNotes.PartsOf(cam, w, h);
        if (view == 1) ReviewKitBridge.Capture(cam, file, w, h);
        else ReviewKitBridge.CaptureVariants(cam, Path.GetDirectoryName(file), new Dictionary<string, IDictionary<string, string>> { [Path.GetFileNameWithoutExtension(file)] = new Dictionary<string, string>() }, w, h);
        var scene = UnityEngine.SceneManagement.SceneManager.GetActiveScene().path;
        Add(new Version { file = file, width = w, height = h, scene = scene, parts = parts });
        sendStatus = scene == "" ? "Save the scene, so the notes that come back can find their way to it." : "";
    }

    void FinishPlayPicture()
    {
        var late = EditorApplication.timeSinceStartup - waitingSince > 10;
        Texture2D tex = null;
        try { if (File.Exists(waitingFor)) tex = Read(waitingFor); } catch (IOException) { } // still being written
        if (tex == null && !late) return;
        var file = waitingFor;
        waitingFor = null;
        Run(() =>
        {
            if (tex == null) throw new ReviewProblem("No picture came. Open the Game view and try again.");
            var cam = Camera.main;
            Add(new Version
            {
                file = file, width = tex.width, height = tex.height, thumb = tex, scene = UnityEngine.SceneManagement.SceneManager.GetActiveScene().path,
                parts = cam != null ? ReviewNotes.PartsOf(cam, tex.width, tex.height) : new Map(),
            });
            sendStatus = "";
        });
    }

    /// template.html comes with the package; a copy of the scripts alone doesn't have it, so it can also sit in ReviewKit/.
    static string Template()
    {
        var package = UnityEditor.PackageManager.PackageInfo.FindForAssembly(typeof(ReviewNotes).Assembly);
        var places = new List<string> { Path.Combine(Home, "template.html") };
        if (package != null) places.Insert(0, Path.Combine(package.resolvedPath, "Editor", "template.html"));
        var found = places.FirstOrDefault(File.Exists);
        if (found == null) throw new ReviewProblem("The empty review page (template.html) isn't here. Install the package from its .tgz download, which has it, or put template.html in the ReviewKit folder.");
        return File.ReadAllText(found);
    }

    void MakePage()
    {
        var template = Template();
        var name = title.Trim() != "" ? title.Trim() : Application.productName;
        var biggest = versions.OrderByDescending(v => (long)v.width * v.height).First();
        var pictures = new Map();
        var spec = ReviewNotes.ImageReview(name, question.Trim(), versions.Select(v => (v.name.Trim() != "" ? v.name : "Untitled", v.file)).ToList(), biggest.width, biggest.height, round, pictures);
        var html = ReviewNotes.PageHtml(template, spec, pictures);
        var path = Path.Combine(Home, "pages", $"{spec["review"]}-r{round}.html");
        Directory.CreateDirectory(Path.GetDirectoryName(path));
        File.WriteAllText(path, html);
        title = name;
        var shots = new Map();
        for (var i = 0; i < versions.Count; i++)
            shots[ReviewNotes.OptionId(i)] = new Map { ["scene"] = versions[i].scene, ["size"] = Size(versions[i].width, versions[i].height), ["parts"] = versions[i].parts };
        var key = $"{spec["review"]} r{round}";
        pages.Remove(key);
        while (pages.Count >= KeepPages) pages.Remove(pages.Keys.First());
        pages[key] = new Map { ["stage"] = Size(biggest.width, biggest.height), ["options"] = shots };
        Keep();
        madePage = path;
        sendStatus = $"{Path.GetFileName(path)} is ready ({new FileInfo(path).Length / 1e6:0.0} MB). Send that file to anyone; they send a feedback file back.";
        Application.OpenURL(new Uri(path).AbsoluteUri);
    }
    static List<object> Size(int w, int h) => new List<object> { (double)w, (double)h };
}
