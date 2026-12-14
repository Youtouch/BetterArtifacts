// Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.

#include "BetterArtifactsEditor.h"

#include "DesktopPlatformModule.h"
#include "Framework/Application/SlateApplication.h"
#include "HAL/PlatformApplicationMisc.h"
#include "HAL/PlatformProcess.h"
#include "IDesktopPlatform.h"
#include "IPythonScriptPlugin.h"
#include "Misc/Base64.h"
#include "Misc/FileHelper.h"
#include "Misc/MessageDialog.h"
#include "Misc/Paths.h"
#include "ToolMenus.h"

#define LOCTEXT_NAMESPACE "BetterArtifactsEditor"

static const TCHAR* GuideUrl = TEXT("https://github.com/Youtouch/BetterArtifacts/blob/main/docs/QUICKSTART-UNREAL.md");

void FBetterArtifactsEditorModule::StartupModule()
{
	UToolMenus::RegisterStartupCallback(
		FSimpleMulticastDelegate::FDelegate::CreateRaw(this, &FBetterArtifactsEditorModule::RegisterMenus));
}

void FBetterArtifactsEditorModule::ShutdownModule()
{
	UToolMenus::UnRegisterStartupCallback(this);
	UToolMenus::UnregisterOwner(this);
}

void FBetterArtifactsEditorModule::RegisterMenus()
{
	FToolMenuOwnerScoped OwnerScoped(this);
	UToolMenu* Menu = UToolMenus::Get()->ExtendMenu("LevelEditor.MainMenu.Tools");
	FToolMenuSection& Section = Menu->AddSection("BetterArtifacts", LOCTEXT("Section", "Review Kit"));

	Section.AddMenuEntry(
		"BetterArtifactsApplyClipboard",
		LOCTEXT("ApplyClipboard", "Apply Feedback From Clipboard"),
		LOCTEXT("ApplyClipboardTip", "Writes the option picked on a review page into your assets. Copy the page's feedback (or its APPLY line) first. Asks before writing; one undo puts it back."),
		FSlateIcon(),
		FUIAction(FExecuteAction::CreateRaw(this, &FBetterArtifactsEditorModule::ApplyFromClipboard)));

	Section.AddMenuEntry(
		"BetterArtifactsApplyFile",
		LOCTEXT("ApplyFile", "Apply Feedback From File..."),
		LOCTEXT("ApplyFileTip", "Writes the option picked on a review page into your assets, from the feedback file the page saved. Asks before writing; one undo puts it back."),
		FSlateIcon(),
		FUIAction(FExecuteAction::CreateRaw(this, &FBetterArtifactsEditorModule::ApplyFromFile)));

	Section.AddMenuEntry(
		"BetterArtifactsStartInbox",
		LOCTEXT("StartInbox", "Start Review Inbox"),
		LOCTEXT("StartInboxTip", "Makes ReviewKit/inbox in the project, so a review agent can ask the editor for tokens, captures and applies while it runs."),
		FSlateIcon(),
		FUIAction(FExecuteAction::CreateRaw(this, &FBetterArtifactsEditorModule::StartInbox)));

	Section.AddMenuEntry(
		"BetterArtifactsGuide",
		LOCTEXT("Guide", "Open the Guide"),
		LOCTEXT("GuideTip", "Opens the BetterArtifacts guide for Unreal in your web browser."),
		FSlateIcon(),
		FUIAction(FExecuteAction::CreateRaw(this, &FBetterArtifactsEditorModule::OpenGuide)));
}

void FBetterArtifactsEditorModule::ApplyFromClipboard()
{
	FString Text;
	FPlatformApplicationMisc::ClipboardPaste(Text);
	if (Text.TrimStartAndEnd().IsEmpty())
	{
		FMessageDialog::Open(EAppMsgType::Ok,
			LOCTEXT("EmptyClipboard", "The clipboard is empty. Copy the feedback from the review page first."));
		return;
	}
	ApplyText(Text);
}

void FBetterArtifactsEditorModule::ApplyFromFile()
{
	IDesktopPlatform* DesktopPlatform = FDesktopPlatformModule::Get();
	if (!DesktopPlatform)
	{
		return;
	}
	TArray<FString> Files;
	const void* Parent = FSlateApplication::Get().FindBestParentWindowHandleForDialogs(nullptr);
	const bool bPicked = DesktopPlatform->OpenFileDialog(
		Parent,
		LOCTEXT("PickFile", "Review feedback").ToString(),
		FPaths::ProjectDir(),
		TEXT(""),
		TEXT("Review feedback (*.json;*.txt)|*.json;*.txt"),
		EFileDialogFlags::None,
		Files);
	if (!bPicked || Files.Num() == 0)
	{
		return;
	}
	FString Text;
	if (!FFileHelper::LoadFileToString(Text, *Files[0]))
	{
		FMessageDialog::Open(EAppMsgType::Ok,
			FText::Format(LOCTEXT("ReadFailed", "Could not read {0}."), FText::FromString(Files[0])));
		return;
	}
	ApplyText(Text);
}

void FBetterArtifactsEditorModule::StartInbox()
{
	RunPython(TEXT("import review_kit_bridge as rk; rk.start_inbox()"));
}

void FBetterArtifactsEditorModule::OpenGuide()
{
	FPlatformProcess::LaunchURL(GuideUrl, nullptr, nullptr);
}

void FBetterArtifactsEditorModule::ApplyText(const FString& Feedback)
{
	const FTCHARToUTF8 Utf8(*Feedback);
	TArray<uint8> Bytes;
	Bytes.Append(reinterpret_cast<const uint8*>(Utf8.Get()), Utf8.Length());
	const FString Encoded = FBase64::Encode(Bytes);
	RunPython(FString::Printf(
		TEXT("import base64, review_kit_bridge as rk; rk.apply_from_menu(base64.b64decode('%s').decode('utf-8'))"),
		*Encoded));
}

bool FBetterArtifactsEditorModule::RunPython(const FString& Command)
{
	IPythonScriptPlugin* Python = IPythonScriptPlugin::Get();
	if (!Python || !Python->IsPythonAvailable())
	{
		FMessageDialog::Open(EAppMsgType::Ok,
			LOCTEXT("NoPython", "Review Kit needs the Python Editor Script Plugin. Turn it on in Edit > Plugins and restart the editor."));
		return false;
	}
	return Python->ExecPythonCommand(*Command);
}

#undef LOCTEXT_NAMESPACE

IMPLEMENT_MODULE(FBetterArtifactsEditorModule, BetterArtifactsEditor)
