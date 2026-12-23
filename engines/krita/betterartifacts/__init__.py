from .qt import Krita, inside

if inside:
    from krita import DockWidgetFactory, DockWidgetFactoryBase
    from .docker import ReviewDocker

    try:  # Krita 6 names it in full
        right = DockWidgetFactoryBase.DockPosition.DockRight
    except AttributeError:
        right = DockWidgetFactoryBase.DockRight
    Krita.instance().addDockWidgetFactory(DockWidgetFactory("betterartifacts_review", right, ReviewDocker))
