// The Review window of the Unity package against the stand-in: the list of notes must be the one every engine makes
// (test/files/engine-notes/expected.json), then a person's round with the window: open, click, tick, answer, apply, send.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Text.RegularExpressions;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using Json = ReviewKitBridge.Json;
using Map = System.Collections.Generic.Dictionary<string, object>;

public class HudTheme : ScriptableObject { public float warnBelow = 0.3f; public Color edge = new Color(0, 0, 0); public string label = "HP"; }

public static class NotesTests
{
    static int checks;
    static string root, shared;
    static void Eq(object want, object got, string what)
    {
        checks++;
        string g = Json.Write(got is IEnumerable<object> l && !(got is Map) ? l.ToList() : got), w = want is string t && !(got is string) && got != null ? t : Json.Write(want);
        if (w != g) throw new Exception($"FAILED: {what}\n  want: {w}\n  got:  {g}");
    }
    static string Here([CallerFilePath] string path = "") => Path.GetDirectoryName(path);

    public static int Run()
    {
        shared = Path.Combine(Here(), "..", "files", "engine-notes");
        root = Directory.CreateDirectory(Path.Combine(Path.GetTempPath(), "ba-notes-" + Guid.NewGuid().ToString("N"))).FullName;
        Application.dataPath = Path.Combine(root, "Assets");
        try { Shared(); Fits(); Places(); Window(); }
        finally { Directory.Delete(root, true); }
        return checks;
    }

    // Numbers to 5 places, since each engine keeps them in its own way.
    static object Round(object v) => v is double d ? Math.Round(d, 5) : v is int i ? (double)i
        : v is Map m ? m.ToDictionary(kv => kv.Key, kv => Round(kv.Value)) : v is List<object> l ? l.Select(Round).ToList() : v;

    static void Same(object want, object got, string at)
    {
        if (want is Map a && got is Map b)
            foreach (var k in a.Keys.Union(b.Keys)) Same(a.TryGetValue(k, out var x) ? x : null, b.TryGetValue(k, out var y) ? y : null, at + "/" + k);
        else if (want is List<object> l && got is List<object> r && l.Count == r.Count)
            for (var i = 0; i < l.Count; i++) Same(l[i], r[i], at + "/" + i);
        else Eq(want, got, at);
    }

    static void Shared()
    {
        var want = (Map)Json.Parse(File.ReadAllText(Path.Combine(shared, "expected.json")));
        foreach (var kv in (Map)want["rounds"])
        {
            var round = (Map)kv.Value;
            var files = ((List<object>)round["files"]).Select(f => Path.Combine(shared, (string)f));
            if (round.ContainsKey("why")) { Eq(round["why"], Why(() => ReviewNotes.ReadFiles(files)), kv.Key); continue; }
            var docs = ReviewNotes.ReadFiles(files);
            var notes = ReviewNotes.NotesOf(docs);
            object S(IEnumerable<string> x) => x.Cast<object>().ToList();
            var got = new Map
            {
                ["files"] = round["files"],
                ["notes"] = notes.Select(n => (object)new Map
                {
                    ["ref"] = n.@ref, ["option"] = n.option, ["label"] = n.label, ["who"] = n.who, ["text"] = n.text, ["title"] = n.title, ["meaning"] = n.meaning,
                    ["on"] = S(n.on), ["place"] = n.place, ["at"] = n.at?.Cast<object>().ToList(), ["time"] = n.time, ["resolved"] = n.resolved,
                    ["replies"] = n.replies.Select(r => (object)new List<object> { r.who, r.text }).ToList(), ["also"] = S(n.also), ["tags"] = S(n.tags), ["priority"] = n.priority,
                }).ToList(),
                ["picks"] = ReviewNotes.PicksOf(docs).Select(p => (object)new Map { ["doc"] = p.doc, ["who"] = p.who, ["option"] = p.option, ["label"] = p.label, ["values"] = p.values }).ToList(),
                ["replies"] = ReviewNotes.ReplyDocs(docs, notes.Select(n => (n, ReviewNotes.AnswerOf(n.meaning == "dislike", n.meaning == "idea" ? "Why?" : "")))).Select(r => (object)new Map { ["name"] = r.name, ["doc"] = r.doc }).ToList(),
            };
            Same(Round(round), Round(got), kv.Key);
        }
        var pictures = new Map();
        var spec = ReviewNotes.ImageReview("Bar <test> & 体力", "", new[] { ("Today", "a.png"), ("B", "b.JPG") }, 1280, 720, 2, pictures);
        Same(Round(want["page"]), Round(new Map { ["spec"] = spec, ["files"] = pictures }), "page");
        foreach (var kv in (Map)want["answers"]) Same(kv.Value, new List<object> { ReviewNotes.AnswerOf(false, kv.Key) ?? new Map(), ReviewNotes.AnswerOf(true, kv.Key) }, "answer to " + kv.Key);
        foreach (var kv in (Map)want["ids"]) Eq(kv.Value, ReviewNotes.ReviewId(kv.Key), "the id of " + kv.Key);
        foreach (var kv in (Map)want["whys"]) Eq(kv.Value, Why(() => ReviewNotes.FeedbackOf(kv.Key, "x.json")), "what's wrong with " + kv.Key);
        Eq("today a z a2 b2", string.Join(" ", new[] { 0, 1, 26, 27, 28 }.Select(ReviewNotes.OptionId)), "option ids");
    }

    static string Why(Action a) { try { a(); return ""; } catch (ReviewProblem p) { return p.Message; } }

    static void Fits()
    {
        List<object> R(params double[] n) => n.Cast<object>().ToList();
        var page = new Map { ["stage"] = R(200, 100), ["options"] = new Map { ["a"] = new Map { ["scene"] = "S.unity", ["size"] = R(100, 100), ["parts"] = new Map { ["HUD"] = R(0, 0, 100, 100), ["HUD/Bar"] = R(40, 40, 20, 20), ["Off"] = R(90, 0, 10, 10) } } } };
        Eq("S.unity#HUD/Bar", ReviewNotes.ThingAt(page, "a", new[] { .5, .5 }), "the smallest thing under the spot");
        Eq("S.unity#HUD", ReviewNotes.ThingAt(page, "a", new[] { .3, .9 }), "a picture in the middle of a wider stage");
        Eq("S.unity", ReviewNotes.ThingAt(page, "a", new[] { .1, .5 }), "beside the picture");
        Eq("S.unity", ReviewNotes.ThingAt(page, "a", null), "a note with no spot");
        Eq("", ReviewNotes.ThingAt(page, "b", new[] { .5, .5 }), "a version nobody kept");
    }

    static GameObject Go(string name, GameObject parent = null, params Type[] with)
    {
        var g = new GameObject(name, with);
        if (parent != null) g.transform.parent = parent.transform;
        return g;
    }

    static GameObject canvas, vitals, box;
    static void Places()
    {
        AssetDatabase.Assets.Clear(); SceneManager.Open.Clear();
        canvas = Go("Canvas", null, typeof(RectTransform)); canvas.AddComponent<Canvas>();
        vitals = Go("Vitals", canvas, typeof(RectTransform));
        box = Go("Door"); box.AddComponent<Renderer>().bounds = new Bounds { min = new Vector3(-0.5f, -0.5f, 2), max = new Vector3(0.5f, 0, 3) };
        var behind = Go("Behind"); behind.AddComponent<Renderer>().bounds = new Bounds { min = new Vector3(-1, -1, -5), max = new Vector3(1, 1, 5) };
        var off = Go("Off"); off.AddComponent<Renderer>().bounds = box.GetComponent<Renderer>().bounds; off.SetActive(false);
        var cam = Go("Main Camera"); Camera.main = cam.AddComponent<Camera>();
        var rt = (RectTransform)canvas.transform; rt.min = new Vector3(0, 0, 0); rt.max = new Vector3(1920, 1080, 0); // an overlay canvas is as big as the screen
        rt = (RectTransform)vitals.transform; rt.min = new Vector3(0, 972, 0); rt.max = new Vector3(480, 1080, 0);
        SceneManager.AddScene("Assets/Scenes/Camp.unity", canvas, box, behind, off, cam);
        Eq("{\"Canvas\":[0,0,1280,720],\"Canvas/Vitals\":[0,0,320,72],\"Door\":[320,360,640,180]}", ReviewNotes.PartsOf(Camera.main, 1280, 720), "where each thing is in the picture");

        var prefab = Go("HUD"); var child = Go("Bar", Go("Canvas", prefab));
        AssetDatabase.Assets["Assets/UI/HUD Big.prefab"] = prefab;
        AssetDatabase.Assets["Assets/UI/Theme.asset"] = new HudTheme();
        AssetDatabase.Assets["Assets/Player.cs"] = new HudTheme { name = "Player" };
        AssetDatabase.Assets["Assets/Scenes/Camp.unity"] = new HudTheme { name = "Camp" };
        AssetDatabase.Assets["Assets/Scenes/Cave.unity"] = new HudTheme { name = "Cave" };
        void Shows(string place, UnityEngine.Object thing, string why = null)
        {
            Selection.activeObject = null;
            Eq(why, ReviewNotes.Show(place), place);
            checks++;
            if (!ReferenceEquals(Selection.activeObject, thing)) throw new Exception($"FAILED: {place} selected {Selection.activeObject}");
        }
        SceneView.lastActiveSceneView = new SceneView { camera = Camera.main };
        Shows("Scene/Canvas/Vitals", vitals); Shows("Scene/Canvas/Vitals#HealthBar.max", vitals); Shows("Assets/Scenes/Camp.unity#Canvas/Vitals", vitals);
        Eq(3, SceneView.lastActiveSceneView.framed, "and the Scene view goes to it");
        Shows("Scene/Canvas/Gone", null, "There is no Canvas/Gone in the open scene. Open the scene it is in and click again.");
        Shows("Assets/UI/HUD%20Big.prefab#Canvas/Bar", child); Shows("Assets/UI/HUD%20Big.prefab#HUD/Canvas/Bar", child); Shows("Assets/UI/HUD%20Big.prefab#HealthBar.max", prefab);
        Eq("Assets/UI/HUD Big.prefab", PrefabStageUtility.opened, "a prefab opens");
        Shows("Assets/UI/HUD%20Big.prefab#Canvas/Gone", null, "HUD Big.prefab has no Canvas/Gone any more.");
        Shows("Assets/UI/HUD%20Big.prefab", prefab); Shows("Assets/UI/Theme.asset#warnBelow", AssetDatabase.Assets["Assets/UI/Theme.asset"]);
        Shows("Assets/Player.cs:12", AssetDatabase.Assets["Assets/Player.cs"]);
        Eq("Assets/Player.cs:12", AssetDatabase.openedAt, "a script opens at its line");
        Shows("Assets/Gone.asset#x", null, "Assets/Gone.asset isn't in this project."); Shows("src/hud.tsx:4", null, "The page says \"src/hud.tsx:4\", which is not a file of this project.");
        EditorSceneManager.saveAnswer = false; Shows("Assets/Scenes/Cave.unity#Rock", null);
        Eq("Assets/Scenes/Camp.unity", SceneManager.GetActiveScene().path, "Cancel keeps the open scene");
        EditorSceneManager.saveAnswer = true;
    }

    // ---------- the window ----------

    static ReviewNotesWindow window;
    static void Call(string method) => typeof(ReviewNotesWindow).GetMethod(method, BindingFlags.NonPublic | BindingFlags.Instance).Invoke(window, null);
    static void Draw() { Gui.said.Clear(); Call("OnGUI"); if (Gui.depth != 0) throw new Exception("FAILED: a group was left open"); }
    static void Press(string button)
    {
        Gui.press = button; Draw();
        checks++;
        if (Gui.press != null) throw new Exception($"FAILED: no button {button} on:\n{string.Join("\n", Gui.said)}");
        Draw();
    }
    static void Sees(string text) { checks++; if (!Gui.said.Any(s => s.Contains(text))) throw new Exception($"FAILED: the window doesn't say {text}:\n{string.Join("\n", Gui.said)}"); }
    static void Reopen() { if (window != null) Call("OnDisable"); window = new ReviewNotesWindow(); Call("OnEnable"); Draw(); }

    static void Window()
    {
        string kit = Path.Combine(root, "ReviewKit"), sam = File.ReadAllText(Path.Combine(shared, "hud-sam.feedback.json"));
        const string hud = "addons/betterartifacts/demo/hud.tscn#";
        // the same reviewers, on this project's things
        sam = sam.Replace(hud + ".:warn_below", "Assets/UI/Theme.asset#warnBelow").Replace(hud + "StyleBoxFlat_frame:border_color", "Assets/UI/Theme.asset#edge")
            .Replace(hud + "Mana:value", "Assets/UI/Theme.asset#mana").Replace(hud + "Health/Bar:color", "Scene/Canvas/Vitals#Bar.color");
        Reopen();
        Sees("When a reviewer presses Send");
        Directory.CreateDirectory(Path.Combine(kit, "in"));
        File.WriteAllText(Path.Combine(kit, "in", "hud-sam.feedback.json"), sam);
        EditorApplication.timeSinceStartup += 100; Call("Tick"); Draw();
        Press("Open the new feedback (1 file)");
        Sees("Low health warning, round 1, from Sam. 7 notes."); Sees("Sam picked: Loud and early"); Sees("On Calm until it matters"); Sees("On the whole round");
        EditorUtility.file = Path.Combine(shared, "hud-lee.feedback.json");
        Press("Open feedback...");
        Sees("from Sam, Lee. 7 notes."); // the same round: added to the one that is open
        Selection.activeObject = null;
        Press("Sam: I never saw it blink");
        Eq(true, ReferenceEquals(Selection.activeObject, vitals), "clicking a note selects what it's about");
        Sees("Lee: Same here, on a phone"); Sees("Problem, high priority, bug, at 0.62 s. From Sam."); Sees("Canvas/Vitals#Bar.color");
        Press("Write replies"); Sees("Tick a note as done or write an answer first.");
        Gui.type["Done"] = true; Draw(); Gui.type["Answer"] = "Blinks at 40% now, “sooner” 🙂"; Draw();
        Press("Sam: bigger numbers"); Sees("which is not a file of this project.");
        Gui.type["Answer"] = "How big?"; Draw();
        Press("Write replies"); Sees("godot-hud-r1-sam.reply.json is in ReviewKit/replies.");
        var reply = (Map)Json.Parse(File.ReadAllText(Path.Combine(kit, "replies", "godot-hud-r1-sam.reply.json")));
        Eq("{\"a#1\":{\"status\":\"done\",\"text\":\"Blinks at 40% now, “sooner” 🙂\"},\"b#1\":{\"status\":\"question\",\"text\":\"How big?\"}}", reply["replies"], "the reply file");
        Eq(1.0, reply["round"], "and its round");
        Reopen(); Sees("7 notes."); Press("Sam: I never saw"); Sees("Blinks at 40% now"); // nothing is lost when the editor closes
        Gui.type["Hide the ones that are done"] = true; Draw(); Draw();
        Eq(false, Gui.said.Any(s => s.Contains("[Sam: I never saw")), "done notes can be hidden");

        var theme = (HudTheme)AssetDatabase.Assets["Assets/UI/Theme.asset"];
        Press("Apply...");
        Sees("Loud and early would change these."); Sees("Theme.asset#warnBelow"); Sees("0.3  →  0.5"); Sees("#000000  →  #ff4d4d"); Sees("has no field \"mana\""); Sees("loose=4");
        Eq(0.3f, theme.warnBelow, "nothing is written before the yes");
        Press("Cancel"); Eq(0.3f, theme.warnBelow, "nor after a no");
        var asked = EditorUtility.Asked.Count;
        Press("Apply..."); Press("Apply");
        Eq(0.5f, theme.warnBelow, "the pick is in the asset"); Eq(asked, EditorUtility.Asked.Count, "with no second question"); Sees("Loud and early is in the project: 2 values changed. 2 left as they were:");

        // send to review
        Press("Send to review");
        Sees("(off) [Make the page]");
        Press("Take a picture"); Sees(": Today"); Sees("Title: Camp");
        Gui.type["What the camera sees"] = "What I see in the Scene view"; Draw();
        Press("Take a picture"); Sees(": Version 2");
        EditorUtility.file = Path.Combine(Here(), "..", "..", "engines", "godot", "icon.png");
        Press("Add pictures..."); Sees(": icon");
        Gui.type["icon"] = "Idea </script>"; Draw();
        Press("Up"); Gui.type["Title"] = "Bar <test> & 体力"; Draw();
        Press("Make the page"); Sees("The empty review page (template.html) isn't here.");
        File.WriteAllText(Path.Combine(kit, "template.html"), "<head><title>RK-TITLE</title></head><script id=\"c\">/*RK-CONFIG*/</script><script id=\"f\">/*RK-FILES*/</script>");
        Press("Make the page"); Sees("bar-test-601c60-r1.html is ready");
        var html = File.ReadAllText(Path.Combine(kit, "pages", "bar-test-601c60-r1.html"));
        Eq(new Uri(Path.Combine(kit, "pages", "bar-test-601c60-r1.html")).AbsoluteUri, Application.opened, "it opens in the browser");
        Eq(2, Regex.Matches(html, "</script>").Count, "what people type can't end the script");
        var spec = (Map)Json.Parse(Regex.Match(html, "id=\"c\">(.*?)</script>").Groups[1].Value);
        Eq("[\"Version 2\",\"Today\",\"Idea </script>\"]", ((List<object>)spec["options"]).Select(o => ((Map)o)["label"]).ToList(), "the versions, in their order");
        Eq("{\"width\":1280,\"height\":720}", spec["stage"], "the stage is the biggest picture");
        Eq(3, ((Map)Json.Parse(Regex.Match(html, "id=\"f\">(.*?)</script>").Groups[1].Value)).Count, "each with its picture");
        Eq(true, html.Contains("<title>Bar &lt;test&gt; &amp; 体力</title>"), "the title");

        // the notes on that page lead back to the thing they were drawn on; option a is the picture taken first
        File.WriteAllText(Path.Combine(kit, "in", "back.feedback.json"), "{\"review\":\"bar-test-601c60\",\"round\":1,\"options\":{\"mine-1\":{\"from\":\"a\",\"marks\":[{\"n\":1,\"kind\":\"pin\",\"on\":[],\"at\":[0.1,0.05],\"meaning\":\"like\"}]}}}");
        Press("Notes"); Gui.type["Hide the ones that are done"] = false; Draw();
        EditorApplication.timeSinceStartup += 100; Call("Tick"); Draw();
        Press("Open the new feedback (1 file)"); Selection.activeObject = null; Press("Keep");
        Eq(true, ReferenceEquals(Selection.activeObject, vitals), "a note on a picture finds its object");
        Press("Send to review"); Sees("Round: 2");

        // in Play mode the Game view's own picture, which lands later
        EditorApplication.isPlaying = true;
        Press("Take a picture"); Sees("Taking a picture...");
        Call("Tick"); File.WriteAllBytes(ScreenCapture.asked, new Texture2D(1, 1, TextureFormat.RGB24, false).EncodeToPNG()); Call("Tick"); Draw();
        Sees(": Version 4");
        EditorApplication.isPlaying = false;
        Reopen(); Press("Send to review"); Sees(": Version 4"); Sees("Title: Bar <test> & 体力");
        Press("Remove"); Eq(false, Gui.said.Any(s => s.EndsWith(": Version 2")), "a version comes off the list");

        // a merged file joins no file it doesn't have: the one opened last takes its place
        Press("Notes");
        void Open(string file, string sees) { EditorUtility.file = Path.Combine(shared, file); Press("Open feedback..."); Sees(sees); }
        Open("door-merged.feedback.json", "from Ana, Kim: lead. 12 notes."); Press("Ana: warmer"); Sees("Change, at 0.40 s, 1.25 s, also on Fast. From Ana.");
        Open("door-lee.feedback.json", "from Lee. 1 note."); Open("door-ana.feedback.json", "from Lee, Ana. 8 notes."); Open("door-merged.feedback.json", "from Ana, Kim: lead. 12 notes.");
        Call("OnDisable");
    }
}
