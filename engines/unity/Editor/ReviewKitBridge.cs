// BetterArtifacts review kit: Unity side. This file works on its own, with no dependencies. Put it in any Editor folder (Assets/Editor/).
//
// It moves values between a Unity project and a review page, three ways, all doing the same thing:
//   Menu      Tools > Review Kit > Copy Tokens From Selection / Apply Feedback From Clipboard / Apply Feedback From File
//             (Review Notes, for people without an agent, is in ReviewNotesWindow.cs and ReviewNotes.cs beside this file)
//   Inbox     with the editor open, an agent writes a command to <project>/ReviewKit/inbox/<name>.json and reads the
//             answer from <project>/ReviewKit/outbox/<name>.json about a second later (the folder must exist).
//   Batch     with the editor closed:  Unity -batchmode -projectPath . -executeMethod ReviewKitBridge.RunFromCommandLine
//             -reviewCommand ReviewKit/cmd.json -reviewResult ReviewKit/result.json        (add -quit only if you like)
//
// Commands (JSON):
//   {"cmd":"ping"}
//   {"cmd":"export", "target":"Assets/UI/Theme.asset", "prefix":"", "fields":["grid.slotSize","accent"]}
//       target: an asset path, or a scene object "Scene/Canvas/Inventory" (+ "component":"InventoryView").
//       fields is optional (all visible fields when left out). Answer: "tokens" ready to paste into review.json.
//   {"cmd":"capture", "camera":"Main Camera", "out":"ReviewKit/captures", "width":1280, "height":720,
//    "options":{"today":{}, "a":{"Assets/UI/Theme.asset#grid.columns":"8"}}}
//       Applies each option's values, renders the camera to <out>/<option>.png, puts every value back.
//   {"cmd":"apply", "feedback": <the feedback JSON, its "apply" block, or the digest text>}  or  {"cmd":"apply", "file":"path"}
//       Writes the developer's pick into the assets as one undo step and saves them. In the editor it asks the
//       developer first (Tools > Review Kit > Ask Before Applying turns that off).
//   Any command may add "scene":"Assets/Scenes/Camp.unity" to open that scene first (refused if the open scene has unsaved changes).
//
// Paths in tokens (~...) are "Assets/X.asset#field.sub" or "Scene/Root/Child#Component.field". Spaces are written %20.
// Field names match loosely: case, m_, _ and - are ignored ("grid.slotSize" finds "m_Grid.m_SlotSize").
// Written without a Unity install to compile against: if it fails to compile in your Unity version, the error names the line.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

[InitializeOnLoad]
public static class ReviewKitBridge
{
    static readonly CultureInfo Inv = CultureInfo.InvariantCulture;
    const string AskPref = "ReviewKit.AskBeforeApplying";
    const string Log = "Review Kit: ";

    // =====================================================================================================
    // Menu
    // =====================================================================================================

    [MenuItem("Tools/Review Kit/Copy Tokens From Selection")]
    static void CopyTokensMenu()
    {
        var target = Selection.activeObject;
        if (target is GameObject go) target = MainComponent(go);
        if (target == null) { Debug.LogWarning(Log + "select an asset or a scene object first."); return; }
        var warnings = new List<string>();
        var tokens = ExportTokenMap(target, "", null, warnings);
        var text = TokensText(tokens);
        EditorGUIUtility.systemCopyBuffer = text;
        Debug.Log($"{Log}copied {tokens.Count} tokens from {target.name}. Paste them into review.json's \"tokens\".\n{text}");
        foreach (var w in warnings) Debug.LogWarning(Log + w);
    }

    [MenuItem("Tools/Review Kit/Apply Feedback From Clipboard")]
    static void ApplyClipboardMenu() => ReportApply(ApplyFeedback(EditorGUIUtility.systemCopyBuffer, ask: true));

    [MenuItem("Tools/Review Kit/Apply Feedback From File...")]
    static void ApplyFileMenu()
    {
        var path = EditorUtility.OpenFilePanel("Review feedback", ProjectRoot, "json");
        if (string.IsNullOrEmpty(path)) return;
        ReportApply(ApplyFeedback(File.ReadAllText(path), ask: true));
    }

    [MenuItem("Tools/Review Kit/Ask Before Applying")]
    static void ToggleAsk() => EditorPrefs.SetBool(AskPref, !EditorPrefs.GetBool(AskPref, true));
    [MenuItem("Tools/Review Kit/Ask Before Applying", true)]
    static bool ToggleAskCheck() { Menu.SetChecked("Tools/Review Kit/Ask Before Applying", EditorPrefs.GetBool(AskPref, true)); return true; }

    [MenuItem("Tools/Review Kit/Create Agent Inbox Folder")]
    static void CreateInbox()
    {
        Directory.CreateDirectory(InboxDir);
        Directory.CreateDirectory(OutboxDir);
        Debug.Log($"{Log}agents can now send commands to {InboxDir} while the editor is open.");
        EditorUtility.RevealInFinder(InboxDir);
    }

    static void ReportApply(Dictionary<string, object> r)
    {
        if (!(r["ok"] is bool ok) || !ok) { Debug.LogError(Log + r["error"]); return; }
        Debug.Log(Log + r["summary"]);
    }

    // =====================================================================================================
    // Commands: the one entry point shared by the inbox and batch mode
    // =====================================================================================================

    public static Dictionary<string, object> RunCommand(string json, bool interactive)
    {
        Dictionary<string, object> cmd;
        try { cmd = Json.Parse(json) as Dictionary<string, object>; }
        catch (Exception e) { return Fail("the command is not valid JSON: " + e.Message); }
        if (cmd == null) return Fail("the command must be a JSON object like {\"cmd\":\"ping\"}.");
        var name = Str(cmd, "cmd");
        try
        {
            var scene = Str(cmd, "scene");
            if (!string.IsNullOrEmpty(scene))
            {
                var err = OpenScene(scene);
                if (err != null) return Fail(err);
            }
            switch (name)
            {
                case "ping":
                    return Ok("pong", new Dictionary<string, object> { ["unity"] = Application.unityVersion, ["project"] = ProjectRoot, ["scene"] = SceneManager.GetActiveScene().path });
                case "export": return ExportCommand(cmd);
                case "capture": return CaptureCommand(cmd);
                case "apply":
                {
                    var file = Str(cmd, "file");
                    string text;
                    if (!string.IsNullOrEmpty(file))
                    {
                        var full = Path.IsPathRooted(file) ? file : Path.Combine(ProjectRoot, file);
                        if (!File.Exists(full)) return Fail($"no file at {full}.");
                        text = File.ReadAllText(full);
                    }
                    else if (cmd.TryGetValue("feedback", out var fb) && fb != null) text = fb is string s ? s : Json.Write(fb);
                    else return Fail("apply needs \"feedback\" (the feedback JSON, its apply block, or the digest) or \"file\".");
                    return ApplyFeedback(text, ask: interactive && EditorPrefs.GetBool(AskPref, true));
                }
                default:
                    return Fail($"unknown command \"{name}\". Use ping, export, capture or apply.");
            }
        }
        catch (Exception e) { return Fail($"{name} failed: {e.GetType().Name}: {e.Message}"); }
    }

    static Dictionary<string, object> ExportCommand(Dictionary<string, object> cmd)
    {
        var target = Str(cmd, "target");
        if (string.IsNullOrEmpty(target)) return Fail("export needs \"target\": an asset path (Assets/...) or a scene object (Scene/Root/Child).");
        UnityEngine.Object obj;
        if (target.StartsWith("Assets/") || target.StartsWith("Packages/"))
        {
            obj = AssetDatabase.LoadMainAssetAtPath(target);
            if (obj == null) return Fail($"no asset at {target}. Paths start with Assets/ and include the extension (.asset, .prefab).");
            if (obj is GameObject prefab) obj = MainComponent(prefab, Str(cmd, "component"));
            if (obj == null) return Fail($"{target} has no component \"{Str(cmd, "component")}\".");
        }
        else
        {
            var go = FindSceneObject(target);
            if (go == null) return Fail($"no object at {target} in the open scene(s). Write it as Scene/Root/Child, or add \"scene\".");
            var compName = Str(cmd, "component");
            obj = MainComponent(go, compName);
            if (obj == null) return Fail($"{target} has no component \"{compName}\".");
        }
        var fields = cmd.TryGetValue("fields", out var f) && f is List<object> list ? list.Select(x => x?.ToString()).Where(x => !string.IsNullOrEmpty(x)).ToList() : null;
        var warnings = new List<string>();
        var tokens = ExportTokenMap(obj, Str(cmd, "prefix") ?? "", fields, warnings);
        var r = Ok($"{tokens.Count} tokens from {obj.name}", new Dictionary<string, object> { ["tokens"] = tokens.ToDictionary(kv => kv.Key, kv => (object)kv.Value) });
        if (warnings.Count > 0) r["warnings"] = warnings.Cast<object>().ToList();
        return r;
    }

    static Dictionary<string, object> CaptureCommand(Dictionary<string, object> cmd)
    {
        var camName = Str(cmd, "camera");
        Camera cam = null;
        if (!string.IsNullOrEmpty(camName))
        {
            var go = FindSceneObject(camName.StartsWith("Scene/") ? camName : "Scene/" + camName) ?? AllSceneObjects().FirstOrDefault(g => g.name == camName);
            cam = go ? go.GetComponent<Camera>() : null;
            if (cam == null) return Fail($"no camera named \"{camName}\" in the open scene(s).");
        }
        else cam = Camera.main ?? AllSceneObjects().Select(g => g.GetComponent<Camera>()).FirstOrDefault(c => c != null);
        if (cam == null) return Fail("no camera in the open scene. Add \"camera\" or \"scene\".");
        var outDir = Str(cmd, "out") ?? "ReviewKit/captures";
        if (!Path.IsPathRooted(outDir)) outDir = Path.Combine(ProjectRoot, outDir);
        int w = Int(cmd, "width", 1280), h = Int(cmd, "height", 720);
        if (!(cmd.TryGetValue("options", out var o) && o is Dictionary<string, object> opts) || opts.Count == 0)
            return Fail("capture needs \"options\": {\"today\": {}, \"a\": {\"Assets/X.asset#field\": \"value\"}}.");
        var options = new Dictionary<string, IDictionary<string, string>>();
        foreach (var kv in opts)
        {
            if (!Regex.IsMatch(kv.Key, @"^[\w-]+$")) return Fail($"option id \"{kv.Key}\" can only use letters, digits, - and _.");
            var vals = new Dictionary<string, string>();
            if (kv.Value is Dictionary<string, object> d) foreach (var v in d) vals[v.Key] = ValueText(v.Value);
            options[kv.Key] = vals;
        }
        var warnings = new List<string>();
        var files = CaptureVariants(cam, outDir, options, w, h, warnings);
        var r = Ok($"captured {files.Count} options with {cam.name}", new Dictionary<string, object> { ["files"] = files.Cast<object>().ToList() });
        if (warnings.Count > 0) r["warnings"] = warnings.Cast<object>().ToList();
        return r;
    }

    // =====================================================================================================
    // Export: fields to one-line tokens
    // =====================================================================================================

    /// The object's visible serialized fields as review kit tokens, as a JSON object's text.
    public static string ExportTokens(UnityEngine.Object obj, string prefix = "") => TokensText(ExportTokenMap(obj, prefix, null, new List<string>()));

    /// { "grid-slot-size": "px 40..140/1 =56 @Grid :Slot Size ~Assets/UI/Theme.asset#grid.slotSize" }
    /// Numbers use their [Range] when they have one, else a range around the current value (say so in the page if it matters).
    public static Dictionary<string, string> ExportTokenMap(UnityEngine.Object obj, string prefix, IList<string> fields, List<string> warnings)
    {
        var tokens = new Dictionary<string, string>();
        var so = new SerializedObject(obj);
        var where = Enc(SourceOf(obj));
        var comp = obj is Component ? obj.GetType().Name + "." : ""; // Scene/Path#Component.field, or Assets/X.prefab#Component.field
        var wanted = fields?.Select(Norm).ToList();
        var found = new HashSet<string>();
        var it = so.GetIterator();
        var enter = true;
        while (it.NextVisible(enter))
        {
            var isString = it.propertyType == SerializedPropertyType.String;
            enter = it.propertyType == SerializedPropertyType.Generic && !it.isArray;
            if (it.propertyPath == "m_Script" || (it.isArray && !isString)) { enter = false; continue; }
            if (wanted != null)
            {
                var n = Norm(it.propertyPath);
                if (!wanted.Contains(n)) continue;
                found.Add(n);
            }
            var spec = SpecFor(obj, it);
            if (spec == null)
            {
                if (wanted != null) warnings.Add($"{it.propertyPath} is a {it.propertyType}, which the page can't tweak (numbers, bools, colors, enums and text only).");
                continue;
            }
            var group = it.depth > 0 ? it.propertyPath.Split('.')[0] : obj.name;
            var key = prefix + Kebab(it.propertyPath);
            for (var i = 2; tokens.ContainsKey(key); i++) key = prefix + Kebab(it.propertyPath) + "-" + i;
            tokens[key] = $"{spec} @{Word(Nice(group))} :{Nice(it.name)} ~{where}#{comp}{it.propertyPath}";
        }
        if (wanted != null)
            foreach (var w in wanted.Where(x => !found.Contains(x)))
                warnings.Add($"no field \"{w}\" on {obj.name} ({obj.GetType().Name}).");
        return tokens;
    }

    static string TokensText(Dictionary<string, string> tokens) =>
        "{\n" + string.Join(",\n", tokens.Select(kv => $"  {Json.Quote(kv.Key)}: {Json.Quote(kv.Value)}")) + "\n}";

    static string SpecFor(UnityEngine.Object obj, SerializedProperty p)
    {
        switch (p.propertyType)
        {
            case SerializedPropertyType.Float:
            {
                var r = RangeOf(obj, p.propertyPath);
                var v = p.floatValue;
                float lo = r != null ? r.min : Mathf.Min(0f, v * 2f), hi = r != null ? r.max : Mathf.Max(1f, Mathf.Abs(v) * 3f);
                return $"{F(lo)}..{F(hi)}/{F(Step(hi - lo))} ={F(v)}";
            }
            case SerializedPropertyType.Integer:
            {
                var r = RangeOf(obj, p.propertyPath);
                var v = p.intValue;
                float lo = r != null ? r.min : Mathf.Min(0, v * 2), hi = r != null ? r.max : Mathf.Max(10, Mathf.Abs(v) * 3);
                return $"{F(Mathf.Round(lo))}..{F(Mathf.Round(hi))}/1 ={v.ToString(Inv)}";
            }
            case SerializedPropertyType.Boolean: return "bool =" + (p.boolValue ? "true" : "false");
            case SerializedPropertyType.Color: return "color =" + Hex(p.colorValue);
            case SerializedPropertyType.Enum:
            {
                var names = p.enumNames;
                if (names == null || names.Length == 0) return null;
                // spaces would split the one-line token, so names are written without them; Write matches them back
                return string.Join("|", names.Select(n => n.Replace(" ", ""))) + " =" + names[Mathf.Clamp(p.enumValueIndex, 0, names.Length - 1)].Replace(" ", "");
            }
            case SerializedPropertyType.String: return "text =" + Word(p.stringValue);
            default: return null; // vectors, references, curves: describe them in the page instead
        }
    }

    // =====================================================================================================
    // Capture: one picture per option
    // =====================================================================================================

    /// For each option: apply its values ({ src: value }), render the camera to <outDir>/<id>.png, then restore every value.
    /// Screen Space Overlay canvases are not seen by cameras, so they are switched to Screen Space Camera while capturing.
    /// UI Toolkit panels are not rendered by cameras: capture those in Play mode with ScreenCapture.CaptureScreenshot.
    public static List<string> CaptureVariants(Camera cam, string outDir, IDictionary<string, IDictionary<string, string>> options, int width = 1280, int height = 720, List<string> warnings = null)
    {
        warnings = warnings ?? new List<string>();
        Directory.CreateDirectory(outDir);
        var files = new List<string>();
        var overlays = Resources.FindObjectsOfTypeAll<Canvas>()
            .Where(c => c.gameObject.scene.IsValid() && c.isRootCanvas && c.renderMode == RenderMode.ScreenSpaceOverlay).ToList();
        var saved = overlays.Select(cv => (canvas: cv, camera: cv.worldCamera, distance: cv.planeDistance)).ToList();
        try
        {
            foreach (var ov in overlays) { ov.renderMode = RenderMode.ScreenSpaceCamera; ov.worldCamera = cam; ov.planeDistance = cam.nearClipPlane + 0.5f; }
            foreach (var kv in options)
            {
                var skipped = new List<string>();
                var undo = Apply(kv.Value, false, skipped);
                foreach (var s in skipped) warnings.Add($"{kv.Key}: {s}");
                try
                {
                    var file = Path.Combine(outDir, kv.Key + ".png");
                    Capture(cam, file, width, height);
                    files.Add(file);
                }
                finally { Apply(undo, false, new List<string>()); }
            }
        }
        finally
        {
            foreach (var sv in saved) { sv.canvas.renderMode = RenderMode.ScreenSpaceOverlay; sv.canvas.worldCamera = sv.camera; sv.canvas.planeDistance = sv.distance; }
            AssetDatabase.Refresh();
        }
        return files;
    }

    public static void Capture(Camera cam, string file, int width = 1280, int height = 720)
    {
        Canvas.ForceUpdateCanvases();
        var rt = new RenderTexture(width, height, 24);
        var prevTarget = cam.targetTexture;
        var prevActive = RenderTexture.active;
        var tex = new Texture2D(width, height, TextureFormat.RGB24, false);
        try
        {
            cam.targetTexture = rt;
            cam.Render();
            RenderTexture.active = rt;
            tex.ReadPixels(new Rect(0, 0, width, height), 0, 0);
            tex.Apply();
            File.WriteAllBytes(file, tex.EncodeToPNG());
        }
        finally
        {
            cam.targetTexture = prevTarget;
            RenderTexture.active = prevActive;
            UnityEngine.Object.DestroyImmediate(tex);
            UnityEngine.Object.DestroyImmediate(rt);
        }
    }

    // =====================================================================================================
    // Apply: the developer's pick back into the project
    // =====================================================================================================

    /// Takes the feedback JSON the review page saves, just its "apply" block, or the digest text (its APPLY line),
    /// and writes the picked values into the assets as one undo step. Returns { ok, summary, applied, skipped } or { ok:false, error }.
    public static Dictionary<string, object> ApplyFeedback(string text, bool ask)
    {
        var pick = new Pick();
        var error = ReadPick(text, pick);
        if (error != null) return Fail(error);
        string option = pick.option, review = pick.review;
        Dictionary<string, string> values = pick.values;
        List<string> noSrc = pick.noSrc, twice = pick.twice;
        if (ask && !Application.isBatchMode)
        {
            var list = string.Join("\n", values.Take(12).Select(kv => $"{Short(kv.Key)} = {kv.Value}")) + (values.Count > 12 ? $"\n…and {values.Count - 12} more" : "");
            if (!EditorUtility.DisplayDialog("Apply review feedback", $"Write option \"{option}\"{(review != null ? $" of {review}" : "")} into the project?\n\n{list}\n\nOne Undo puts it all back.", "Apply", "Cancel"))
                return Fail("the developer cancelled the apply in the editor.");
        }
        var skipped = new List<string>();
        Undo.IncrementCurrentGroup();
        var group = Undo.GetCurrentGroup();
        Undo.SetCurrentGroupName($"Apply review {review ?? ""} option {option}");
        var old = Apply(values, true, skipped);
        Undo.CollapseUndoOperations(group);
        AssetDatabase.SaveAssets();
        var applied = old.Select(kv => (object)new Dictionary<string, object> { ["src"] = kv.Key, ["was"] = kv.Value, ["now"] = values[kv.Key] }).ToList();
        var result = Ok($"applied {old.Count} of {values.Count} values from option \"{option}\"{(review != null ? $" of {review}" : "")}." +
            (skipped.Count > 0 ? $" Skipped {skipped.Count}: {string.Join(" ", skipped)}" : "") +
            (noSrc.Count > 0 ? $" Left for you (no ~path): {string.Join(", ", noSrc)}." : "") +
            (twice.Count > 0 ? $" Two values for one field, the later one written: {string.Join(", ", twice)}." : "") +
            (SceneManager.GetActiveScene().isDirty ? " The scene has unsaved changes: save it to keep scene values." : ""),
            new Dictionary<string, object> { ["option"] = option, ["applied"] = applied });
        if (skipped.Count > 0) result["skipped"] = skipped.Cast<object>().ToList();
        if (noSrc.Count > 0) result["withoutPath"] = noSrc.Cast<object>().ToList();
        if (twice.Count > 0) result["twice"] = twice.Cast<object>().ToList();
        if (old.Count == 0) { result["ok"] = false; result["error"] = "nothing was applied. " + string.Join(" ", skipped); }
        return result;
    }

    /// What a feedback text says to write: the picked option's values by place, the ones with no place, and the ones given twice.
    public class Pick
    {
        public string option, review;
        public readonly Dictionary<string, string> values = new Dictionary<string, string>();
        public readonly List<string> noSrc = new List<string>();
        public readonly List<string> twice = new List<string>(); // two picked values for one field: the later one is written, and the result says so
    }

    /// Fills pick from any form of feedback. Returns null, or why there is nothing to write.
    public static string ReadPick(string text, Pick pick)
    {
        if (string.IsNullOrWhiteSpace(text)) return "the feedback is empty. Copy it from the review page (Copy feedback) or the database first.";
        var values = pick.values;
        var noSrc = pick.noSrc;
        void Put(string src, string value) { if (values.TryGetValue(src, out var had) && had != value) pick.twice.Add($"{Short(src)} ({had} then {value})"); values[src] = value; }
        var t = text.Trim();
        if (t.StartsWith("{"))
        {
            Dictionary<string, object> doc;
            try { doc = Json.Parse(t) as Dictionary<string, object>; }
            catch (Exception e) { return "the feedback is not valid JSON: " + e.Message; }
            if (doc == null) return "the feedback JSON must be an object.";
            pick.review = Str(doc, "review");
            var block = doc.TryGetValue("apply", out var a) && a is Dictionary<string, object> ab ? ab : doc.ContainsKey("set") ? doc : null;
            if (block == null)
            {
                // a feedback document with no pick: maybe its digest still has one
                var dg = Str(doc, "digest");
                if (dg != null && dg.Contains("\nAPPLY ")) return ReadPick(dg, pick);
                return doc.ContainsKey("pick") && doc["pick"] == null
                    ? "the developer hasn't picked an option yet, so there is nothing to apply."
                    : "the picked option has no values that differ from Today, so there is nothing to apply.";
            }
            pick.option = Str(block, "option");
            if (block.TryGetValue("set", out var s) && s is List<object> set)
                foreach (var item in set.OfType<Dictionary<string, object>>())
                {
                    var src = Str(item, "src"); var value = item.TryGetValue("value", out var v) ? ValueText(v) : null;
                    if (value == null) continue;
                    if (string.IsNullOrEmpty(src)) noSrc.Add($"{Str(item, "token")}={value}"); else Put(src, value);
                }
        }
        else
        {
            var line = t.Split('\n').Select(l => l.Trim()).FirstOrDefault(l => l.StartsWith("APPLY "));
            if (line == null) return "no APPLY line in this text. The developer has to pick an option on the page, or paste the feedback JSON.";
            var m = Regex.Match(line, @"^APPLY (\S+): (.*)$");
            if (!m.Success) return "could not read the APPLY line: " + line;
            pick.option = m.Groups[1].Value;
            var r = Regex.Match(t, @"^REVIEW (\S+)", RegexOptions.Multiline);
            if (r.Success) pick.review = r.Groups[1].Value;
            string asset = null; // "A#x=1; #y=2": an entry that starts with # is in the asset before it
            foreach (var raw in m.Groups[2].Value.Split(new[] { "; " }, StringSplitOptions.RemoveEmptyEntries))
            {
                var pair = raw.StartsWith("#") && asset != null ? asset + raw : raw;
                var eq = pair.IndexOf('=');
                if (eq <= 0) continue;
                var key = pair.Substring(0, eq); var value = pair.Substring(eq + 1);
                var hash = key.IndexOf('#'); // a value may hold # too (colors), so look only before the =
                if (hash > 0) { asset = key.Substring(0, hash); Put(key, value); } else noSrc.Add(pair);
            }
        }
        if (values.Count == 0)
            return noSrc.Count > 0
                ? $"none of the picked values says where it lives (no ~path on the tokens): {string.Join(", ", noSrc)}. Set them by hand, or add ~paths next round."
                : "the pick has no values to apply.";
        return null;
    }

    /// What applying these values would do, without doing it: for each, what it is now and becomes, or why it can't be written.
    public static List<(string src, string was, string now, string why)> Preview(IDictionary<string, string> values)
    {
        var list = new List<(string, string, string, string)>();
        foreach (var kv in values)
        {
            var hash = kv.Key.IndexOf('#');
            if (hash < 0) { list.Add((kv.Key, null, null, "it has no #field")); continue; }
            var (obj, path, why) = Resolve(Dec(kv.Key.Substring(0, hash)), kv.Key.Substring(hash + 1));
            if (obj == null) { list.Add((kv.Key, null, null, why)); continue; }
            var so = new SerializedObject(obj); // a copy of the values: nothing is written unless it is applied
            var p = so.FindProperty(path) ?? FindLoose(so, path);
            if (p == null) { list.Add((kv.Key, null, null, $"{obj.name} has no field \"{path}\".")); continue; }
            var was = Read(p);
            list.Add(Write(p, kv.Value) ? (kv.Key, was, Read(p), null) : (kv.Key, null, null, $"\"{kv.Value}\" doesn't fit a {p.propertyType}."));
        }
        return list;
    }

    /// Sets "Assets/X.asset#path.to.field" (or "Scene/Root/Child#Component.field") to each value.
    /// Returns the old values of what was set, so a capture can put them back. Problems go to skipped.
    public static Dictionary<string, string> Apply(IDictionary<string, string> values, bool record, List<string> skipped = null)
    {
        skipped = skipped ?? new List<string>();
        var old = new Dictionary<string, string>();
        foreach (var kv in values)
        {
            var hash = kv.Key.IndexOf('#');
            if (hash < 0) { skipped.Add($"\"{kv.Key}\" has no #field."); continue; }
            var (obj, path, why) = Resolve(Dec(kv.Key.Substring(0, hash)), kv.Key.Substring(hash + 1));
            if (obj == null) { skipped.Add(why); continue; }
            var so = new SerializedObject(obj);
            var p = so.FindProperty(path) ?? FindLoose(so, path);
            if (p == null) { skipped.Add($"{obj.name} ({obj.GetType().Name}) has no field \"{path}\"."); continue; }
            var was = Read(p);
            if (!Write(p, kv.Value)) { skipped.Add($"could not set {Short(kv.Key)} ({p.propertyType}) to \"{kv.Value}\"."); continue; }
            if (record) so.ApplyModifiedProperties(); else so.ApplyModifiedPropertiesWithoutUndo();
            old[kv.Key] = was;
            if (EditorUtility.IsPersistent(obj)) EditorUtility.SetDirty(obj);
            else if (obj is Component c && c.gameObject.scene.IsValid()) EditorSceneManager.MarkSceneDirty(c.gameObject.scene);
            else if (obj is GameObject g && g.scene.IsValid()) EditorSceneManager.MarkSceneDirty(g.scene);
        }
        return old;
    }

    static (UnityEngine.Object obj, string path, string why) Resolve(string where, string path)
    {
        if (where.StartsWith("Assets/") || where.StartsWith("Packages/"))
        {
            var asset = AssetDatabase.LoadMainAssetAtPath(where);
            if (asset == null) return (null, path, $"no asset at {where}.");
            if (asset is GameObject prefab) return OnObject(prefab, path, where); // a prefab: Assets/X.prefab#Component.field
            return (asset, path, null);
        }
        var go = FindSceneObject(where);
        if (go == null) return (null, path, $"no object at {where} in the open scene(s).");
        return OnObject(go, path, where);
    }

    // "Component.field" on a GameObject; falls back to the first component that has the field.
    static (UnityEngine.Object, string, string) OnObject(GameObject go, string path, string where)
    {
        var dot = path.IndexOf('.');
        if (dot > 0)
        {
            var compName = path.Substring(0, dot);
            var comp = go.GetComponents<Component>().FirstOrDefault(x => x != null && x.GetType().Name == compName);
            if (comp != null) return (comp, path.Substring(dot + 1), null);
        }
        foreach (var c in go.GetComponents<Component>())
        {
            if (c == null) continue; // a missing script
            var so = new SerializedObject(c);
            if (so.FindProperty(path) != null || FindLoose(so, path) != null) return (c, path, null);
        }
        return (null, path, $"no component on {where} has \"{path}\".");
    }

    static SerializedProperty FindLoose(SerializedObject so, string path)
    {
        var want = Norm(path);
        var it = so.GetIterator();
        while (it.Next(true)) if (Norm(it.propertyPath) == want) return it.Copy();
        return null;
    }

    static string Read(SerializedProperty p)
    {
        switch (p.propertyType)
        {
            case SerializedPropertyType.Float: return F(p.floatValue);
            case SerializedPropertyType.Integer: return p.intValue.ToString(Inv);
            case SerializedPropertyType.Boolean: return p.boolValue ? "true" : "false";
            case SerializedPropertyType.Color: return Hex(p.colorValue);
            case SerializedPropertyType.Enum: return p.enumNames.Length > 0 ? p.enumNames[Mathf.Clamp(p.enumValueIndex, 0, p.enumNames.Length - 1)].Replace(" ", "") : "";
            case SerializedPropertyType.String: return p.stringValue;
            default: return "";
        }
    }

    static bool Write(SerializedProperty p, string v)
    {
        v = (v ?? "").Trim();
        switch (p.propertyType)
        {
            case SerializedPropertyType.Float:
            {
                if (!float.TryParse(v, NumberStyles.Float, Inv, out var f)) return false;
                p.floatValue = f; return true;
            }
            case SerializedPropertyType.Integer:
            {
                if (!double.TryParse(v, NumberStyles.Float, Inv, out var d)) return false;
                p.intValue = (int)Math.Round(d); return true;
            }
            case SerializedPropertyType.Boolean:
                if (v != "true" && v != "false" && v != "1" && v != "0") return false;
                p.boolValue = v == "true" || v == "1"; return true;
            case SerializedPropertyType.Color:
            {
                if (!ColorUtility.TryParseHtmlString(v.StartsWith("#") ? v : "#" + v, out var c)) return false;
                p.colorValue = c; return true;
            }
            case SerializedPropertyType.Enum:
            {
                var key = v.Replace(" ", "").Replace("_", "");
                var idx = Array.FindIndex(p.enumNames, n => string.Equals(n.Replace(" ", "").Replace("_", ""), key, StringComparison.OrdinalIgnoreCase));
                if (idx < 0) return false;
                p.enumValueIndex = idx; return true;
            }
            case SerializedPropertyType.String: p.stringValue = v; return true;
            default: return false;
        }
    }

    // =====================================================================================================
    // Inbox (editor open) and batch mode (editor closed)
    // =====================================================================================================

    internal static string ProjectRoot => Directory.GetParent(Application.dataPath).FullName;
    static string InboxDir => Path.Combine(ProjectRoot, "ReviewKit", "inbox");
    static string OutboxDir => Path.Combine(ProjectRoot, "ReviewKit", "outbox");
    static double nextPoll;

    static ReviewKitBridge()
    {
        if (!Application.isBatchMode) EditorApplication.update += PollInbox;
    }

    static void PollInbox()
    {
        if (EditorApplication.timeSinceStartup < nextPoll) return;
        nextPoll = EditorApplication.timeSinceStartup + 1.0;
        if (EditorApplication.isCompiling || EditorApplication.isUpdating || EditorApplication.isPlayingOrWillChangePlaymode) return;
        if (!Directory.Exists(InboxDir)) return;
        foreach (var file in Directory.GetFiles(InboxDir, "*.json").OrderBy(f => f))
        {
            string json;
            try { json = File.ReadAllText(file); } catch (IOException) { continue; } // still being written
            try { File.Delete(file); } catch (IOException) { continue; }
            Debug.Log($"{Log}running {Path.GetFileName(file)} from the agent inbox.");
            var result = RunCommand(json, interactive: true);
            Directory.CreateDirectory(OutboxDir);
            var outFile = Path.Combine(OutboxDir, Path.GetFileName(file));
            File.WriteAllText(outFile + ".tmp", Json.Write(result, pretty: true));
            if (File.Exists(outFile)) File.Delete(outFile);
            File.Move(outFile + ".tmp", outFile); // the agent never reads a half-written answer
            if (result.TryGetValue("ok", out var ok) && ok is bool b && b) Debug.Log(Log + result["summary"]);
            else Debug.LogWarning(Log + (result.TryGetValue("error", out var e) ? e : "failed"));
        }
    }

    /// Unity -batchmode -projectPath <p> -executeMethod ReviewKitBridge.RunFromCommandLine -reviewCommand <cmd.json> [-reviewResult <out.json>]
    public static void RunFromCommandLine()
    {
        var args = Environment.GetCommandLineArgs();
        string Arg(string name) { var i = Array.IndexOf(args, name); return i >= 0 && i + 1 < args.Length ? args[i + 1] : null; }
        var cmdPath = Arg("-reviewCommand");
        var resultPath = Arg("-reviewResult") ?? Path.Combine(OutboxDir, "result.json");
        Dictionary<string, object> result;
        if (cmdPath == null) result = Fail("pass -reviewCommand <file.json>.");
        else
        {
            var full = Path.IsPathRooted(cmdPath) ? cmdPath : Path.Combine(ProjectRoot, cmdPath);
            result = File.Exists(full) ? RunCommand(File.ReadAllText(full), interactive: false) : Fail($"no command file at {full}.");
        }
        if (!Path.IsPathRooted(resultPath)) resultPath = Path.Combine(ProjectRoot, resultPath);
        Directory.CreateDirectory(Path.GetDirectoryName(resultPath));
        File.WriteAllText(resultPath, Json.Write(result, pretty: true));
        var good = result.TryGetValue("ok", out var ok) && ok is bool b && b;
        Console.WriteLine("ReviewKit result: " + Json.Write(result));
        EditorApplication.Exit(good ? 0 : 1);
    }

    internal static string OpenScene(string path)
    {
        for (var i = 0; i < SceneManager.sceneCount; i++) if (SceneManager.GetSceneAt(i).path == path) return null;
        if (!File.Exists(Path.Combine(ProjectRoot, path))) return $"no scene at {path}.";
        if (!Application.isBatchMode && Enumerable.Range(0, SceneManager.sceneCount).Any(i => SceneManager.GetSceneAt(i).isDirty))
            return $"the open scene has unsaved changes, so {path} was not opened. Save it, or open {path} yourself.";
        EditorSceneManager.OpenScene(path, OpenSceneMode.Single);
        return null;
    }

    // =====================================================================================================
    // Helpers
    // =====================================================================================================

    static Dictionary<string, object> Ok(string summary, Dictionary<string, object> extra = null)
    {
        var r = new Dictionary<string, object> { ["ok"] = true, ["summary"] = summary };
        if (extra != null) foreach (var kv in extra) r[kv.Key] = kv.Value;
        return r;
    }
    static Dictionary<string, object> Fail(string error) => new Dictionary<string, object> { ["ok"] = false, ["error"] = error };
    static string Str(Dictionary<string, object> d, string k) => d != null && d.TryGetValue(k, out var v) && v != null ? (v is string s ? s : ValueText(v)) : null;
    static int Int(Dictionary<string, object> d, string k, int def) => d.TryGetValue(k, out var v) && v is double n ? (int)n : def;
    static string ValueText(object v) => v is bool b ? (b ? "true" : "false") : v is double n ? n.ToString("R", Inv) : v?.ToString();

    static UnityEngine.Object MainComponent(GameObject go, string name = null)
    {
        var comps = go.GetComponents<Component>().Where(c => c != null).ToList();
        if (!string.IsNullOrEmpty(name)) return comps.FirstOrDefault(c => c.GetType().Name == name);
        // the first script of the project's own is usually the one with the tunable values
        return comps.OfType<MonoBehaviour>().FirstOrDefault(c => !(c.GetType().Namespace ?? "").StartsWith("UnityEngine") && !(c.GetType().Namespace ?? "").StartsWith("TMPro"))
            ?? (UnityEngine.Object)go;
    }

    internal static IEnumerable<GameObject> AllSceneObjects()
    {
        for (var i = 0; i < SceneManager.sceneCount; i++)
        {
            var s = SceneManager.GetSceneAt(i);
            if (!s.isLoaded) continue;
            foreach (var root in s.GetRootGameObjects())
                foreach (var t in root.GetComponentsInChildren<Transform>(true)) yield return t.gameObject;
        }
    }

    // "Scene/Canvas/Inventory" → the object at that path in any open scene, inactive ones included.
    internal static GameObject FindSceneObject(string where)
    {
        var parts = where.Split('/').ToList();
        if (parts.Count > 0 && parts[0] == "Scene") parts.RemoveAt(0);
        if (parts.Count == 0) return null;
        for (var i = 0; i < SceneManager.sceneCount; i++)
        {
            var s = SceneManager.GetSceneAt(i);
            if (!s.isLoaded) continue;
            foreach (var root in s.GetRootGameObjects())
            {
                if (root.name != parts[0]) continue;
                var t = parts.Count == 1 ? root.transform : root.transform.Find(string.Join("/", parts.Skip(1)));
                if (t != null) return t.gameObject;
            }
        }
        return null;
    }

    static string SourceOf(UnityEngine.Object obj)
    {
        var path = AssetDatabase.GetAssetPath(obj);
        if (!string.IsNullOrEmpty(path)) return path;
        if (obj is Component c) return "Scene" + PathOf(c.transform);
        if (obj is GameObject g) return "Scene" + PathOf(g.transform);
        return obj.name;
    }
    internal static string PathOf(Transform t) => t.parent ? PathOf(t.parent) + "/" + t.name : "/" + t.name;

    static RangeAttribute RangeOf(UnityEngine.Object obj, string propertyPath)
    {
        var type = obj.GetType();
        FieldInfo fi = null;
        foreach (var part in propertyPath.Split('.'))
        {
            fi = null;
            for (var t = type; t != null && fi == null; t = t.BaseType)
                fi = t.GetField(part, BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic);
            if (fi == null) return null;
            type = fi.FieldType;
        }
        return fi?.GetCustomAttribute<RangeAttribute>();
    }

    static string Hex(Color c) => "#" + (c.a >= 0.999f ? ColorUtility.ToHtmlStringRGB(c) : ColorUtility.ToHtmlStringRGBA(c)).ToLowerInvariant();
    static string F(float v) => Math.Round(v, 4).ToString(Inv);
    static float Step(float span) => span <= 2 ? 0.01f : span <= 20 ? 0.1f : 1f;
    internal static string Norm(string s) => (s ?? "").Replace("m_", "").Replace("_", "").Replace("-", "").ToLowerInvariant();
    static string Kebab(string path) => Regex.Replace(path.Replace("m_", "").Replace('.', '-'), "([a-z0-9])([A-Z])", "$1-$2").ToLowerInvariant();
    static string Nice(string s) => ObjectNames.NicifyVariableName(s);
    static string Word(string s) => (s ?? "").Replace(' ', '_');
    static string Enc(string path) => path.Replace("%", "%25").Replace(" ", "%20"); // a token's ~path ends at the first space
    internal static string Dec(string path) => path.Replace("%20", " ").Replace("%25", "%");
    static string Short(string src) { var h = src.IndexOf('#'); return h < 0 ? src : Path.GetFileNameWithoutExtension(Dec(src.Substring(0, h))) + "#" + src.Substring(h + 1); }

    // =====================================================================================================
    // A small JSON reader and writer (JsonUtility can't read the feedback's maps)
    // =====================================================================================================

    public static class Json
    {
        public static object Parse(string s) { var i = 0; var v = Value(s, ref i); Ws(s, ref i); if (i < s.Length) throw new FormatException($"unexpected '{s[i]}' at {i}"); return v; }

        static void Ws(string s, ref int i) { while (i < s.Length && char.IsWhiteSpace(s[i])) i++; }

        static object Value(string s, ref int i)
        {
            Ws(s, ref i);
            if (i >= s.Length) throw new FormatException("unexpected end");
            var c = s[i];
            if (c == '{')
            {
                var d = new Dictionary<string, object>(); i++; Ws(s, ref i);
                if (i < s.Length && s[i] == '}') { i++; return d; }
                while (true)
                {
                    Ws(s, ref i);
                    if (i >= s.Length || s[i] != '"') throw new FormatException($"expected a quoted key at {i}");
                    var k = Text(s, ref i); Ws(s, ref i);
                    if (i >= s.Length || s[i] != ':') throw new FormatException($"expected ':' at {i}");
                    i++; d[k] = Value(s, ref i); Ws(s, ref i);
                    if (i < s.Length && s[i] == ',') { i++; continue; }
                    if (i < s.Length && s[i] == '}') { i++; return d; }
                    throw new FormatException($"expected ',' or '}}' at {i}");
                }
            }
            if (c == '[')
            {
                var l = new List<object>(); i++; Ws(s, ref i);
                if (i < s.Length && s[i] == ']') { i++; return l; }
                while (true)
                {
                    l.Add(Value(s, ref i)); Ws(s, ref i);
                    if (i < s.Length && s[i] == ',') { i++; continue; }
                    if (i < s.Length && s[i] == ']') { i++; return l; }
                    throw new FormatException($"expected ',' or ']' at {i}");
                }
            }
            if (c == '"') return Text(s, ref i);
            if (Lit(s, ref i, "true")) return true;
            if (Lit(s, ref i, "false")) return false;
            if (Lit(s, ref i, "null")) return null;
            var start = i;
            while (i < s.Length && "+-0123456789.eE".IndexOf(s[i]) >= 0) i++;
            if (i == start || !double.TryParse(s.Substring(start, i - start), NumberStyles.Float, CultureInfo.InvariantCulture, out var n))
                throw new FormatException($"unexpected '{c}' at {start}");
            return n;
        }

        static bool Lit(string s, ref int i, string w)
        {
            if (string.CompareOrdinal(s, i, w, 0, w.Length) != 0) return false;
            i += w.Length; return true;
        }

        static string Text(string s, ref int i)
        {
            var sb = new StringBuilder(); i++; // opening quote
            while (i < s.Length)
            {
                var c = s[i++];
                if (c == '"') return sb.ToString();
                if (c != '\\') { sb.Append(c); continue; }
                if (i >= s.Length) break;
                var e = s[i++];
                switch (e)
                {
                    case 'n': sb.Append('\n'); break;
                    case 't': sb.Append('\t'); break;
                    case 'r': sb.Append('\r'); break;
                    case 'b': sb.Append('\b'); break;
                    case 'f': sb.Append('\f'); break;
                    case 'u':
                        if (i + 4 > s.Length) throw new FormatException("bad \\u escape");
                        sb.Append((char)int.Parse(s.Substring(i, 4), NumberStyles.HexNumber, CultureInfo.InvariantCulture)); i += 4; break;
                    default: sb.Append(e); break; // \" \\ \/
                }
            }
            throw new FormatException("unterminated string");
        }

        public static string Quote(string s)
        {
            var sb = new StringBuilder("\"");
            foreach (var c in s ?? "")
            {
                if (c == '"') sb.Append("\\\"");
                else if (c == '\\') sb.Append("\\\\");
                else if (c == '\n') sb.Append("\\n");
                else if (c == '\r') sb.Append("\\r");
                else if (c == '\t') sb.Append("\\t");
                else if (c < ' ') sb.Append("\\u").Append(((int)c).ToString("x4", CultureInfo.InvariantCulture));
                else sb.Append(c);
            }
            return sb.Append('"').ToString();
        }

        public static string Write(object v, bool pretty = false) { var sb = new StringBuilder(); Write(sb, v, pretty, 0); return sb.ToString(); }

        static void Write(StringBuilder sb, object v, bool pretty, int depth)
        {
            string Nl(int level) => pretty ? "\n" + new string(' ', level * 2) : "";
            switch (v)
            {
                case null: sb.Append("null"); break;
                case bool b: sb.Append(b ? "true" : "false"); break;
                case string s: sb.Append(Quote(s)); break;
                case double dbl: sb.Append(dbl.ToString("R", CultureInfo.InvariantCulture)); break;
                case float f: sb.Append(f.ToString("R", CultureInfo.InvariantCulture)); break;
                case int n: sb.Append(n.ToString(CultureInfo.InvariantCulture)); break;
                case IDictionary<string, object> map:
                {
                    sb.Append('{'); var first = true;
                    foreach (var kv in map) { sb.Append(first ? "" : ",").Append(Nl(depth + 1)).Append(Quote(kv.Key)).Append(pretty ? ": " : ":"); Write(sb, kv.Value, pretty, depth + 1); first = false; }
                    if (!first) sb.Append(Nl(depth));
                    sb.Append('}'); break;
                }
                case IEnumerable<object> list:
                {
                    sb.Append('['); var first = true;
                    foreach (var x in list) { sb.Append(first ? "" : ",").Append(Nl(depth + 1)); Write(sb, x, pretty, depth + 1); first = false; }
                    if (!first) sb.Append(Nl(depth));
                    sb.Append(']'); break;
                }
                default: sb.Append(Quote(v.ToString())); break;
            }
        }
    }
}
