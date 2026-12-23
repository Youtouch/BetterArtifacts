// BetterArtifacts review kit, Unity side, for people without an agent: feedback files as a list of notes, finding what a
// note is about, the reply files, and the review page made from pictures. The window is in ReviewNotesWindow.cs.
//
// The formats: spec/feedback.md and spec/reply.md. The list follows connect/apps/review_notes.py and the page follows
// connect/apps/review_page.py, as the Godot add-on's notes.gd does: test/files/engine-notes holds what all of them must give.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using Json = ReviewKitBridge.Json;
using Map = System.Collections.Generic.Dictionary<string, object>;

/// What went wrong, as a sentence for the person who pressed the button.
public class ReviewProblem : Exception { public ReviewProblem(string message) : base(message) { } }

public static class ReviewNotes
{
    static readonly CultureInfo Inv = CultureInfo.InvariantCulture;

    public class Note
    {
        public int doc;                    // which feedback file
        public string @ref = "", id = "";  // what a reply answers: b#2, b#note, b#timing, overall, picture#cart
        public string option = "", label = "", who = "", text = "", title = "", meaning = "note", kind = "note", time = "", priority = "";
        public string place = "";          // the thing in the project it is about, when the page knew
        public List<string> on = new List<string>(), also = new List<string>(), tags = new List<string>(); // also: other options it is about
        public double[] at;                // the spot on the picture, as fractions, or null
        public List<(string who, string text)> replies = new List<(string, string)>();
        public bool resolved;
        public string key = "";            // names it the same way after the editor was closed
        public Note Copy() { var n = (Note)MemberwiseClone(); n.on = new List<string>(on); n.also = new List<string>(also); n.tags = new List<string>(tags); n.replies = new List<(string, string)>(replies); return n; }
    }

    public class PickLine { public int doc; public string who, option, label; public bool values; }

    static readonly Dictionary<string, string> Words = new Dictionary<string, string>
        { ["dislike"] = "Problem", ["change"] = "Change", ["like"] = "Keep", ["idea"] = "Idea", ["note"] = "Note" };
    const string Spoken = "Spoken note: listen to it on the page";
    /// Problem, Change, Keep, Idea or Note.
    public static string WordOf(string meaning) => Words.TryGetValue(meaning ?? "", out var w) ? w : "Note";
    /// The color the review page draws it in.
    public static Color ColorOf(string meaning) =>
        ColorUtility.TryParseHtmlString(meaning == "dislike" ? "#ff3b30" : meaning == "change" ? "#ffb020" : meaning == "like" ? "#34c759" : meaning == "idea" ? "#2d9cff" : "#8e8e93", out var c) ? c : Color.white;

    // =====================================================================================================
    // Small things
    // =====================================================================================================

    internal static object Get(Map d, string k) => d != null && d.TryGetValue(k, out var v) ? v : null;
    internal static Map MapOf(object v) => v as Map ?? new Map();
    static List<object> List(object v) => v as List<object> ?? new List<object>();
    static IEnumerable<Map> Rows(object v) => List(v).OfType<Map>();
    internal static string Str(object v) => v == null ? "" : v is bool b ? (b ? "true" : "false") : v is double d ? d.ToString("R", Inv) : v.ToString();
    internal static string OneLine(object v) => string.Join(" ", Str(v).Split((char[])null, StringSplitOptions.RemoveEmptyEntries));
    static bool Number(object v, out double n) { n = v is double d ? d : 0; return v is double && !double.IsNaN(n) && !double.IsInfinity(n); }
    static double[] Point(object v) => List(v).Count == 2 && Number(List(v)[0], out var x) && Number(List(v)[1], out var y) ? new[] { x, y } : null;
    static string F2(object v) => Number(v, out var n) ? n.ToString("0.00", Inv) : "?";
    internal static int RoundOf(Map doc) => Number(Get(doc, "round"), out var n) ? (int)n : 1;

    /// Letters, digits, _ and - of any language; anything else becomes one dash.
    public static string Slug(string text, bool lower = true) => Regex.Replace(lower ? (text ?? "").ToLowerInvariant() : text ?? "", @"[^\w-]+", "-").Trim('-');

    /// A review's id from its title. The page keeps only plain letters in an id: é becomes e, and other scripts add a few
    /// characters that tell their titles apart (the same ones as connect/apps/review_page.py).
    public static string ReviewId(string title)
    {
        var bare = string.Concat((title ?? "").ToLowerInvariant().Normalize(NormalizationForm.FormD)
            .Where(c => CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark).Select(c => NoAccent.TryGetValue(c, out var s) ? s : c.ToString()));
        var plain = Regex.Replace(bare, "[^a-z0-9_]+", "-").Trim('-');
        if (bare.Any(c => c > 127 && char.IsLetterOrDigit(c)))
            using (var md5 = MD5.Create())
                plain += (plain == "" ? "review-" : "-") + string.Concat(md5.ComputeHash(Encoding.UTF8.GetBytes(title)).Take(3).Select(b => b.ToString("x2")));
        return plain == "" ? "review" : plain;
    }
    static readonly Dictionary<char, string> NoAccent = new Dictionary<char, string>
        { ['ß'] = "ss", ['æ'] = "ae", ['œ'] = "oe", ['ø'] = "o", ['ð'] = "d", ['þ'] = "th", ['đ'] = "d", ['ħ'] = "h", ['ı'] = "i", ['ł'] = "l" };

    // =====================================================================================================
    // Reading
    // =====================================================================================================

    /// A feedback document from one file's text, or a ReviewProblem.
    public static Map FeedbackOf(string text, string name)
    {
        Map doc = null;
        try { doc = Json.Parse((text ?? "").TrimStart('\uFEFF')) as Map; } catch (FormatException) { }
        if (doc != null && !doc.ContainsKey("options") && Get(doc, "data") is Map inner) doc = inner; // as a database keeps it
        if (Get(doc, "pages") is List<object> && !doc.ContainsKey("options"))
            throw new ReviewProblem($"{name} holds a whole session of several pages. On each page, use Save file and open those.");
        if (doc != null && (doc.ContainsKey("panels") || doc.ContainsKey("set") && !doc.ContainsKey("options"))) throw new ReviewProblem($"{name} is the review itself, not the feedback a reviewer sent back.");
        if (!(Get(doc, "options") is Map) || OneLine(Get(doc, "review")) == "") throw new ReviewProblem($"{name} is not a feedback file from a review page. Send on the page saves one: its name ends in .feedback.json.");
        return doc;
    }

    /// The documents of these files as they count (AsOneRound). All of one round, or a ReviewProblem.
    public static List<Map> ReadFiles(IEnumerable<string> paths)
    {
        var docs = new List<Map>();
        foreach (var path in paths)
        {
            string text;
            try { text = File.ReadAllText(path); }
            catch (FileNotFoundException) { throw new ReviewProblem($"{Path.GetFileName(path)} isn't there any more."); }
            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { throw new ReviewProblem($"{Path.GetFileName(path)} can't be read: {e.Message}"); }
            docs.Add(FeedbackOf(text, Path.GetFileName(path)));
        }
        if (docs.Any(d => RoundKey(d) != RoundKey(docs[0]))) throw new ReviewProblem("These files are about different reviews or rounds. Open the ones of one round together.");
        return AsOneRound(docs);
    }

    public static string RoundKey(Map d) => $"{Str(Get(d, "review"))} r{RoundOf(d)}";
    static string When(Map d) => Str(Get(d, "sentAt")) != "" ? Str(Get(d, "sentAt")) : Str(Get(d, "updatedAt"));

    /// The documents as they count: a merged one stands for everyone in it, a person's newest one for their older ones, what
    /// people said under a note is on the note, and each picture of a set is an option of its own.
    public static List<Map> AsOneRound(List<Map> docs)
    {
        var merged = docs.Where(IsMerged).ToList();
        if (merged.Count > 1) throw new ReviewProblem("These are two merged files of one round. Open only the newest one.");
        if (merged.Count == 1)
        {
            var has = List(Get(merged[0], "reviewers")).Select(n => OneLine(n).ToLowerInvariant()).ToList();
            var left = docs.Find(d => !IsMerged(d) && !has.Contains(Who(d).ToLowerInvariant()));
            if (left != null) throw new ReviewProblem($"The merged file doesn't have {(Who(left) != "" ? Who(left) + "'s" : "everyone's")} notes. Open everyone's own files, without the merged one.");
            docs = merged;
        }
        var whos = docs.Select((d, i) => Who(d) == "" ? "#" + i : Who(d).ToLowerInvariant()).ToList();
        docs = whos.Distinct().Select(w => docs.Where((d, i) => whos[i] == w).Aggregate((a, b) => string.CompareOrdinal(When(b), When(a)) >= 0 ? b : a)).ToList();
        Talk(docs);
        return docs.Select(PicturesApart).ToList();
    }

    static bool IsMerged(Map d) => Str(Get(d, "status")) == "merged";
    static string Who(Map d) => OneLine(Get(d, "reviewer"));
    static string NumberOf(Map m, int i) => Get(m, "n") != null ? Str(Get(m, "n")) : (i + 1).ToString(Inv);

    // Puts what people said under each other's notes, from everyone's "team", on the notes: replies, and whether it's settled.
    static void Talk(List<Map> docs)
    {
        docs = docs.Where(d => !IsMerged(d)).ToList(); // a merge did it already, and what it couldn't place is about no note in it
        var marks = new Dictionary<string, Map>();
        var settled = new Dictionary<Map, Map>();
        foreach (var d in docs)
            foreach (var kv in MapOf(Get(d, "options")))
            {
                var i = 0;
                foreach (var m in Rows(Get(MapOf(kv.Value), "marks")))
                {
                    marks[$"{Who(d).ToLowerInvariant()}|{kv.Key}#{NumberOf(m, i++)}"] = m;
                    if (Str(Get(m, "id")) != "") marks[$"{Who(d).ToLowerInvariant()}|id:{kv.Key}/{Str(Get(m, "id"))}"] = m; // together with its option: hand-written files use the same ones on every option
                }
            }
        foreach (var d in docs)
            foreach (var t in Rows(Get(d, "team")))
            {
                var on = Regex.Match(Str(Get(t, "on")), @"^(?:(.+):)?([^:#\s]+#\S+)$"); // a name can have a colon in it
                if (!on.Success) continue;
                var who = (OneLine(on.Groups[1].Value) != "" ? OneLine(on.Groups[1].Value) : Who(d)).ToLowerInvariant();
                var r = on.Groups[2].Value;
                if (!marks.TryGetValue($"{who}|id:{r.Split('#')[0]}/{Str(Get(t, "id"))}", out var m) && !marks.TryGetValue($"{who}|{r}", out m)) continue;
                var by = OneLine(Get(t, "by")) != "" ? OneLine(Get(t, "by")) : Who(d);
                m["thread"] = Rows(Get(m, "thread")).Concat(Rows(Get(t, "replies")).Select(x => new Map(x) { ["by"] = by })).OrderBy(x => Str(Get(x, "at")), StringComparer.Ordinal).Cast<object>().ToList();
                if (Get(t, "resolved") is Map s && (!settled.TryGetValue(m, out var last) || string.CompareOrdinal(Str(Get(s, "at")), Str(Get(last, "at"))) >= 0)) settled[m] = s;
            }
        foreach (var kv in settled) if (Get(kv.Value, "done") is true) kv.Key["resolved"] = kv.Value;
    }

    // A review of many pictures as one where each picture is an option. What is not about one picture stays on its version.
    static Map PicturesApart(Map d)
    {
        if (!(Get(d, "set") is Map set) || !(Get(set, "items") is List<object>)) return d;
        var items = Rows(Get(set, "items")).Where(x => Get(x, "id") != null).ToList();
        var ask = Str(Get(set, "ask"));
        Map options = new Map(), apart = new Map();
        Map At(string item, string version)
        {
            var key = version == "set" ? item : item + "-" + version;
            if (Get(apart, key) is Map there) return there;
            Map f = MapOf(Get(options, version)), x = items.Find(i => Str(Get(i, "id")) == item);
            string label = OneLine(Get(f, "label")), file = Str(Get(x, "file")) != "" ? Str(Get(x, "file")) : item;
            var named = ask == "changes" ? (version == "today" ? "before" : version == "a" ? "after" : version) : label != "" ? label : version;
            var o = new Map { ["label"] = version == "set" ? file : $"{file} ({named})", ["marks"] = new List<object>(), ["where"] = Get(f, "where") };
            apart[key] = o;
            return o;
        }
        foreach (var kv in MapOf(Get(d, "options")))
        {
            if (!(kv.Value is Map f)) continue;
            var own = new List<object>();
            options[kv.Key] = new Map(f) { ["marks"] = own };
            var i = 0;
            foreach (var m in Rows(Get(f, "marks")))
            {
                var n = NumberOf(m, i++);
                var screen = Str(Get(m, "screen"));
                (screen == "" ? own : List(At(screen, kv.Key)["marks"])).Add(new Map(m) { ["n"] = n, ["ref"] = $"{kv.Key}#{n}" });
            }
        }
        foreach (var x in items.Where(x => Str(Get(x, "note")) != ""))
        {
            var o = At(Str(Get(x, "id")), ask == "choose" ? "set" : ask == "changes" ? "a" : Str(Get(d, "pick")) != "" ? Str(Get(d, "pick")) : "today");
            o["note"] = (Str(Get(x, "verdict")) == "reject" && Get(d, "reviewers") == null ? "Rejected: " : "") + Str(Get(x, "note"));
            o["noteRef"] = "picture#" + Str(Get(x, "id"));
        }
        foreach (var kv in apart) options[kv.Key] = kv.Value;
        var one = new Map(d) { ["options"] = options };
        one.Remove("set");
        return one;
    }

    /// Every note of these documents, in the order of the files.
    public static List<Note> NotesOf(List<Map> docs)
    {
        var notes = new List<Note>();
        for (var di = 0; di < docs.Count; di++)
        {
            var d = docs[di];
            var me = OneLine(Get(d, "reviewer"));
            // a merged file writes "Name: words"; of two names that fit, the longer one
            var people = Get(d, "reviewers") is List<object> l ? l.Select(Str).OrderByDescending(p => p.Length).ToList() : null;
            foreach (var kv in MapOf(Get(d, "options")))
            {
                if (!(kv.Value is Map f)) continue;
                var label = OneLine(Get(f, "label"));
                Note New() => new Note { doc = di, option = kv.Key, label = label == "" ? kv.Key : label, who = me };
                var i = 0;
                foreach (var m in Rows(Get(f, "marks"))) notes.Add(Mark(m, i++, f, New()));
                var tried = Rows(Get(f, "retimes")).ToList();
                if (tried.Count == 0 && Get(f, "retime") is Map one) tried.Add(one);
                foreach (var r in tried)
                    foreach (var e in Rows(Get(r, "edits")))
                    {
                        var n = New();
                        n.@ref = kv.Key + "#timing"; n.text = "Timing: " + EditWords(e); n.kind = "timing"; n.meaning = "change";
                        if (OneLine(Get(r, "by")) != "") n.who = OneLine(Get(r, "by"));
                        notes.Add(n);
                    }
                Said(notes, New(), Get(f, "noteRef") as string ?? kv.Key + "#note", Get(f, "note"), people);
            }
            Said(notes, new Note { doc = di, who = me }, "overall", Str(Get(d, "overall")) == "" && Get(d, "voice") is Map ? Spoken : Get(d, "overall"), people);
            foreach (var kv in MapOf(Get(d, "lastRound")))
                if (kv.Value is Map v && Get(v, "ok") is bool ok && !ok)
                    notes.Add(new Note { doc = di, who = me, @ref = "last:" + kv.Key, meaning = "change", text = $"Not settled yet from last round, {kv.Key}: {(OneLine(Get(v, "text")) != "" ? OneLine(Get(v, "text")) : "still open")}" });
        }
        foreach (var n in notes)
        {
            n.title = n.text != "" ? n.text : WordOf(n.meaning) + (n.on.Count > 0 ? " on " + string.Join(", ", n.on) : "");
            n.key = $"{RoundKey(docs[n.doc])} {(n.id != "" ? n.who : OneLine(Get(docs[n.doc], "reviewer")))} {(n.id != "" ? n.option + "/" + n.id : n.@ref)}";
        }
        return notes;
    }

    static Note Mark(Map m, int i, Map f, Note n)
    {
        n.@ref = Get(m, "ref") as string ?? $"{n.option}#{NumberOf(m, i)}";
        n.id = Str(Get(m, "id"));
        if (OneLine(Get(m, "by")) != "") n.who = OneLine(Get(m, "by"));
        n.text = OneLine(Get(m, "label"));
        if (n.text == "" && Get(m, "voice") is Map) n.text = Spoken;
        n.meaning = Words.ContainsKey(Str(Get(m, "meaning"))) ? Str(Get(m, "meaning")) : "note";
        n.kind = Get(m, "kind") != null ? Str(Get(m, "kind")) : "mark";
        var parts = List(Get(m, "on")).Select(Str).ToList();
        var to = MapOf(Get(m, "to"));
        if (n.kind == "arrow" && Str(Get(to, "part")) != "") parts.Insert(0, Str(Get(to, "part"))); // an arrow is about what it points to
        var where = MapOf(Get(f, "where"));
        foreach (var p in parts)
        {
            if (n.place == "" && Get(where, p) is string place) n.place = place;
            if (p != "picture" && p != "model" && p != "page" && !n.on.Contains(OneLine(p))) n.on.Add(OneLine(p)); // those three stand for the whole picture
        }
        n.at = n.kind == "arrow" && Point(Get(to, "at")) != null ? Point(Get(to, "at")) : Point(Get(m, "at"));
        var also = MapOf(Get(m, "also")); // other moments and options the same note is about
        var times = List(Get(also, "times")).Where(t => Number(t, out _)).Select(t => F2(t) + " s").ToList();
        if (Point(Get(m, "span")) is double[] span) times.Insert(0, $"{F2(span[0])} to {F2(span[1])} s");
        else if (Number(Get(m, "t"), out _)) times.Insert(0, F2(Get(m, "t")) + " s");
        n.time = string.Join(", ", times);
        n.also = List(Get(also, "options")).Select(Str).ToList();
        foreach (var r in Rows(Get(m, "thread"))) n.replies.Add((OneLine(Get(r, "by")), OneLine(Get(r, "text"))));
        n.replies.RemoveAll(r => r.text == "");
        n.resolved = Get(m, "resolved") is Map || Get(m, "resolved") is true;
        n.tags = List(Get(m, "tags")).Select(OneLine).ToList();
        var pr = Str(Get(m, "priority"));
        n.priority = pr == "high" || pr == "medium" || pr == "low" ? pr : "";
        return n;
    }

    static string EditWords(Map e)
    {
        switch (Str(Get(e, "do")))
        {
            case "hold": return $"hold {F2(Get(e, "seconds"))} s at {F2(Get(e, "at"))} s";
            case "cut": return $"cut {F2(Get(e, "from"))}-{F2(Get(e, "to"))} s";
            default: return $"{F2(Get(e, "from"))}-{F2(Get(e, "to"))} s at {(Get(e, "rate") != null ? Str(Get(e, "rate")) : "?")}×";
        }
    }

    static void Said(List<Note> notes, Note n, string r, object text, List<string> people)
    {
        if (OneLine(text) == "") return;
        n.@ref = r;
        if (people == null) { n.text = OneLine(text); notes.Add(n); return; }
        foreach (var line in Str(text).Split('\n')) // the lines after a name are the same person's; before any name, nobody's
        {
            var name = people.Find(p => line.StartsWith(p + ": ", StringComparison.Ordinal));
            if (name != null) n.who = OneLine(name);
            var c = n.Copy();
            c.text = OneLine(name != null ? line.Substring(name.Length + 2) : line);
            if (c.text != "") notes.Add(c);
        }
    }

    /// What an option is called.
    public static string LabelOf(Map doc, string option)
    {
        var label = OneLine(Get(MapOf(Get(MapOf(Get(doc, "options")), option)), "label"));
        return label == "" ? option : label;
    }

    /// "Sam picked Corners", for each file that has a pick.
    public static List<PickLine> PicksOf(List<Map> docs)
    {
        var picks = new List<PickLine>();
        for (var i = 0; i < docs.Count; i++)
        {
            var id = Str(Get(docs[i], "pick"));
            if (id == "") continue;
            picks.Add(new PickLine { doc = i, who = OneLine(Get(docs[i], "reviewer")), option = id, label = LabelOf(docs[i], id), values = Rows(Get(MapOf(Get(docs[i], "apply")), "set")).Any() });
        }
        return picks;
    }

    // =====================================================================================================
    // Answering
    // =====================================================================================================

    /// What a tick and a line of text say as an answer, or null for neither.
    public static Map AnswerOf(bool done, string text)
    {
        text = (text ?? "").Trim();
        Map A(string status, string words) => new Map { ["status"] = status, ["text"] = words };
        if (done) return A("done", text == "" ? "Done." : text);
        if (text == "") return null;
        var no = Regex.Match(text, @"^won['’]?t do\b", RegexOptions.IgnoreCase);
        if (no.Success) { var rest = text.Substring(no.Length).TrimStart(':', '.', ',', ' '); return A("wontdo", rest == "" ? "Won't do." : rest); }
        return A(text.EndsWith("?") ? "question" : "answered", text);
    }

    /// The reply files, one for each feedback document that got an answer.
    public static List<(string name, Map doc)> ReplyDocs(List<Map> docs, IEnumerable<(Note note, Map answer)> answers)
    {
        var files = new List<(string, Map)>();
        var all = answers.Where(a => a.answer != null && !a.note.@ref.StartsWith("last:")).ToList();
        for (var i = 0; i < docs.Count; i++)
        {
            var replies = new Map();
            foreach (var (n, a) in all) if (n.doc == i) replies[n.@ref] = a;
            if (replies.Count == 0) continue;
            string who = Slug(OneLine(Get(docs[i], "reviewer"))), review = Slug(Str(Get(docs[i], "review")), false);
            files.Add(($"{(review == "" ? "review" : review)}-r{RoundOf(docs[i])}{(who != "" && docs.Count > 1 ? "-" + who : "")}.reply.json",
                new Map { ["format"] = "betterartifacts.reply/1.0", ["review"] = Get(docs[i], "review"), ["round"] = RoundOf(docs[i]), ["replies"] = replies }));
        }
        return files;
    }

    // =====================================================================================================
    // Finding what a note is about
    // =====================================================================================================

    /// Opens and selects what a note is about: Assets/UI/HUD.prefab#Canvas/Vitals (a prefab's child), a scene's object
    /// (Scene/Canvas/Vitals, or Assets/Scenes/Camp.unity#Canvas/Vitals), an asset, a script (Player.cs:12). A
    /// #Component.field after any of them is fine. Returns null, or a sentence that says why it couldn't.
    public static string Show(string place)
    {
        var hash = place.IndexOf('#');
        var file = ReviewKitBridge.Dec(hash < 0 ? place : place.Substring(0, hash));
        var inside = hash < 0 ? "" : ReviewKitBridge.Dec(place.Substring(hash + 1));
        if (file.StartsWith("Scene/")) return Select(ReviewKitBridge.FindSceneObject(file), $"There is no {file.Substring(6)} in the open scene. Open the scene it is in and click again.");
        var line = Regex.Match(file, @"^(.*\.\w+):(\d+)$");
        if (line.Success) file = line.Groups[1].Value;
        if (!file.StartsWith("Assets/") && !file.StartsWith("Packages/")) return $"The page says \"{place}\", which is not a file of this project.";
        var asset = AssetDatabase.LoadMainAssetAtPath(file);
        if (asset == null) return $"{file} isn't in this project.";
        if (file.EndsWith(".unity") && inside != "")
        {
            if (!SceneIsOpen(file))
            {
                if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return null; // they pressed Cancel
                EditorSceneManager.OpenScene(file, OpenSceneMode.Single);
            }
            return Select(ReviewKitBridge.FindSceneObject("Scene/" + inside) ?? ReviewKitBridge.FindSceneObject("Scene/" + inside.Split('#')[0]), $"{Path.GetFileName(file)} is open, but it has no {inside} any more.");
        }
        if (asset is GameObject prefab && inside != "")
        {
            var there = Child(prefab, inside); // null: the part after # is a component's field, on the prefab's root
            if (there == null && (inside.Contains("/") || !inside.Contains("."))) return $"{Path.GetFileName(file)} has no {inside} any more.";
            var stage = PrefabStageUtility.OpenPrefab(file);
            if (stage != null) return Select(there == null ? stage.prefabContentsRoot : Child(stage.prefabContentsRoot, inside), $"{Path.GetFileName(file)} has no {inside} any more.");
        }
        if (line.Success) AssetDatabase.OpenAsset(asset, int.Parse(line.Groups[2].Value, Inv));
        EditorUtility.FocusProjectWindow();
        Selection.activeObject = asset;
        EditorGUIUtility.PingObject(asset);
        return null;
    }

    static bool SceneIsOpen(string path)
    {
        for (var i = 0; i < UnityEngine.SceneManagement.SceneManager.sceneCount; i++)
            if (UnityEngine.SceneManagement.SceneManager.GetSceneAt(i).path == path) return true;
        return false;
    }

    static string Select(GameObject go, string why)
    {
        if (go == null) return why;
        Selection.activeObject = go;
        EditorGUIUtility.PingObject(go);
        if (SceneView.lastActiveSceneView != null) SceneView.lastActiveSceneView.FrameSelected();
        return null;
    }

    // A child by its path, which may start with the root's own name, end with "#Component.field" or ".field"; null if there is none.
    static GameObject Child(GameObject root, string path)
    {
        path = path.Split('#')[0];
        if (path == root.name) return root;
        foreach (var p in new[] { path, path.StartsWith(root.name + "/") ? path.Substring(root.name.Length + 1) : path })
        {
            var t = root.transform.Find(p);
            if (t != null) return t.gameObject;
        }
        return null;
    }

    /// What a note drawn on a picture is about, from what was kept when the picture was taken: the smallest thing under
    /// the spot, the scene itself when there is none, "" for a picture of nothing we know.
    /// page: { stage: [w, h], options: { id: { scene, size: [w, h], parts: { "Canvas/Vitals": [x, y, w, h] } } } }
    public static string ThingAt(Map page, string option, double[] at)
    {
        var shot = MapOf(Get(MapOf(Get(page, "options")), option));
        var scene = Str(Get(shot, "scene"));
        double[] stage = Point(Get(page, "stage")), size = Point(Get(shot, "size"));
        if (scene == "" || at == null || stage == null || size == null) return scene;
        var k = Math.Min(stage[0] / size[0], stage[1] / size[1]); // a picture of another shape sits in the middle of the stage
        double x = (at[0] * stage[0] - (stage[0] - size[0] * k) / 2) / k, y = (at[1] * stage[1] - (stage[1] - size[1] * k) / 2) / k;
        string best = null;
        var least = double.MaxValue;
        foreach (var kv in MapOf(Get(shot, "parts")))
        {
            var r = List(kv.Value).OfType<double>().ToArray();
            if (r.Length != 4 || x < r[0] || y < r[1] || x > r[0] + r[2] || y > r[1] + r[3] || r[2] * r[3] > least) continue;
            least = r[2] * r[3]; best = kv.Key; // of two the same size, the later one is on top
        }
        return best != null ? scene + "#" + best : scene;
    }

    // =====================================================================================================
    // Pictures
    // =====================================================================================================

    /// Where each thing of the open scenes is in a picture cam takes: { "Canvas/Vitals": [x, y, width, height] }.
    public static Map PartsOf(Camera cam, int width, int height)
    {
        var parts = new Map();
        var c = new Vector3[8];
        foreach (var go in ReviewKitBridge.AllSceneObjects())
        {
            if (!go.activeInHierarchy) continue;
            var points = 0;
            Func<Vector3, Vector3> project = cam.WorldToViewportPoint;
            if (go.transform is RectTransform rt && go.GetComponentInParent<Canvas>() is Canvas canvas && canvas != null)
            {
                rt.GetWorldCorners(c);
                points = 4;
                var root = canvas.rootCanvas;
                if (root.renderMode == RenderMode.ScreenSpaceOverlay) // laid out on the screen, not in front of the camera
                {
                    var s = new Vector3[4];
                    ((RectTransform)root.transform).GetWorldCorners(s);
                    project = p => new Vector3((p.x - s[0].x) / (s[2].x - s[0].x), (p.y - s[0].y) / (s[2].y - s[0].y), 1);
                }
            }
            else if (go.GetComponent<Renderer>() is Renderer r && r != null && r.enabled)
            {
                Vector3 a = r.bounds.min, b = r.bounds.max;
                for (; points < 8; points++) c[points] = new Vector3((points & 1) == 0 ? a.x : b.x, (points & 2) == 0 ? a.y : b.y, (points & 4) == 0 ? a.z : b.z);
            }
            if (points == 0) continue;
            float x0 = 1, y0 = 1, x1 = 0, y1 = 0;
            var ahead = true;
            for (var i = 0; i < points; i++)
            {
                var p = project(c[i]);
                if (p.z <= 0) { ahead = false; break; } // partly behind the camera: it has no box in the picture
                x0 = Mathf.Min(x0, p.x); y0 = Mathf.Min(y0, 1 - p.y); x1 = Mathf.Max(x1, p.x); y1 = Mathf.Max(y1, 1 - p.y);
            }
            x0 = Mathf.Max(x0, 0); y0 = Mathf.Max(y0, 0); x1 = Mathf.Min(x1, 1); y1 = Mathf.Min(y1, 1);
            if (!ahead || x1 <= x0 || y1 <= y0) continue;
            parts[ReviewKitBridge.PathOf(go.transform).TrimStart('/')] = new List<object> { Px(x0 * width), Px(y0 * height), Px((x1 - x0) * width), Px((y1 - y0) * height) };
        }
        return parts;
    }
    static object Px(float v) => (double)Mathf.Round(v);

    // =====================================================================================================
    // The page
    // =====================================================================================================

    static readonly Dictionary<string, string> Types = new Dictionary<string, string>
        { ["png"] = "image/png", ["jpg"] = "image/jpeg", ["jpeg"] = "image/jpeg", ["webp"] = "image/webp", ["gif"] = "image/gif" };
    // The picture fills the whole stage, so a note's place on the page is its place in the picture.
    const string FillCss = ".rk-panels{padding:0;gap:0}.rk-p{border-radius:0}.rk-p-body{padding:0}";

    /// today, a, b, ... z, a2, b2, ...
    public static string OptionId(int i) => i == 0 ? "today" : (char)('a' + (i - 1) % 26) + (i > 26 ? ((i - 1) / 26 + 1).ToString(Inv) : "");

    /// A review of pictures; the first is Today. files gets { name in the page: path on disk }.
    public static Map ImageReview(string title, string question, IList<(string name, string file)> versions, int width, int height, int round, Map files)
    {
        var several = versions.Count > 1;
        var options = new List<object>();
        for (var i = 0; i < versions.Count; i++)
        {
            var name = OptionId(i) + Path.GetExtension(versions[i].file).ToLowerInvariant();
            files[name] = versions[i].file;
            options.Add(new Map { ["id"] = OptionId(i), ["label"] = versions[i].name, ["summary"] = "", ["media"] = new Map { ["type"] = "image", ["src"] = name } });
        }
        return new Map
        {
            ["format"] = "betterartifacts.review/1.3", ["review"] = ReviewId(title), ["round"] = round, ["title"] = title,
            ["question"] = string.IsNullOrEmpty(question) ? (several ? "Which one, and why?" : "What should change?") : question,
            ["maker"] = new Map(), // a person made it here: the page tells reviewers to send the file to that person, not to an agent
            ["view"] = several ? "grid" : "single",
            ["panels"] = new List<object> { new Map { ["image"] = files.Keys.First(), ["part"] = "picture" } },
            ["options"] = options,
            ["stage"] = new Map { ["width"] = width, ["height"] = height },
        };
    }

    // inside <script>, only "</" and "<!--" can end or change the element
    static string Script(object value) => Json.Write(value).Replace("</", "<\\/").Replace("<!--", "<\\u0021--");

    /// The empty review page (template.html) with the review and its pictures written in.
    public static string PageHtml(string template, Map spec, Map files)
    {
        const string config = "/*RK-CONFIG*/", pictures = "/*RK-FILES*/";
        int a = template.IndexOf(config, StringComparison.Ordinal), b = template.IndexOf(pictures, StringComparison.Ordinal);
        if (a < 0 || b < a) throw new ReviewProblem("template.html is not the empty review page. Install the package again.");
        var urls = new Map();
        foreach (var kv in files)
        {
            var path = (string)kv.Value;
            if (!Types.TryGetValue(Path.GetExtension(path).TrimStart('.').ToLowerInvariant(), out var type)) throw new ReviewProblem($"{Path.GetFileName(path)}: use a .png, .jpg or .webp picture.");
            if (!File.Exists(path)) throw new ReviewProblem($"The picture {Path.GetFileName(path)} is gone. Take it off the list and take it again.");
            urls[kv.Key] = $"data:{type};base64,{Convert.ToBase64String(File.ReadAllBytes(path))}";
        }
        var head = template.Substring(0, a);
        head = Once(head, "RK-TITLE", Str(Get(spec, "title")).Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;"));
        head = Once(head, "</head>", "<style>\n" + FillCss + "\n</style>\n</head>");
        return head + Script(spec) + template.Substring(a + config.Length, b - a - config.Length) + Script(urls) + template.Substring(b + pictures.Length);
    }
    static string Once(string s, string find, string put)
    {
        var i = s.IndexOf(find, StringComparison.Ordinal);
        return i < 0 ? s : s.Substring(0, i) + put + s.Substring(i + find.Length);
    }
}
