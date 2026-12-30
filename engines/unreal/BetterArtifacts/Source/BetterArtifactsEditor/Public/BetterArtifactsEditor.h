// Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.

#pragma once

#include "CoreMinimal.h"
#include "Modules/ModuleInterface.h"

/**
 * Adds entries to the Tools menu of the level editor. Each entry hands the work to review_kit_bridge.py, which this
 * plugin ships in Content/Python, so the C++ side only gathers the feedback text and calls Python.
 */
class FBetterArtifactsEditorModule : public IModuleInterface
{
public:
	virtual void StartupModule() override;
	virtual void ShutdownModule() override;

private:
	void RegisterMenus();

	void ApplyFromClipboard();
	void ApplyFromFile();
	void StartInbox();
	void OpenGuide();

	/** Calls review_kit_bridge.apply_from_menu with the text, passed as base64 so no quote or newline can break the call. */
	void ApplyText(const FString& Feedback);
	bool RunPython(const FString& Command);
};
