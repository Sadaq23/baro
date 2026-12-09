from typing import List, Literal, Optional
from pydantic import BaseModel, Field, model_validator

SoundTrap = Literal["P_B", "V_F", "TH"]
PackLevel = Literal["L0_BEGINNER", "L1_SENTENCE", "L2_ROLEPLAY"]
PackKind = Literal["starter_vocab", "sentence_frame", "dialogue", "street_speed"]

class SlotOption(BaseModel):
    id: str = Field(pattern=r"^opt_[a-z0-9_]+$")
    wordEn: str = Field(min_length=1)
    wordSo: str = Field(min_length=1)
    fullSentenceEn: str = Field(min_length=3)
    fullSentenceSo: str = Field(min_length=3)
    svgAsset: str = Field(pattern=r"^[a-z0-9_/-]+\.svg$")
    audioEnHash: Optional[str] = None
    audioSoHash: Optional[str] = None
    soundTraps: List[SoundTrap] = []

class SentenceFrame(BaseModel):
    id: str = Field(pattern=r"^frm_[a-z0-9_]+$")
    packId: str
    templateEn: str
    templateSo: str
    grammarBridgeSo: str = Field(min_length=10, max_length=220)
    sceneSvg: str = Field(pattern=r"^[a-z0-9_/-]+\.svg$")
    slots: List[SlotOption] = Field(min_length=2)

    @model_validator(mode="after")
    def check_placeholder(self):
        if "{slot}" not in self.templateEn:
            raise ValueError(f"{self.id}: templateEn must contain '{{slot}}'")
        return self

class DialogueOption(BaseModel):
    id: str = Field(pattern=r"^dopt_[a-z0-9_]+$")
    textEn: str = Field(min_length=3)
    textSo: str = Field(min_length=3)
    audioEnHash: Optional[str] = None
    soundTraps: List[SoundTrap] = []

class DialogueTurn(BaseModel):
    id: str = Field(pattern=r"^trn_[a-z0-9_]+$")
    partnerEn: str = Field(min_length=3)
    partnerSo: str = Field(min_length=3)
    audioEnHash: Optional[str] = None
    options: List[DialogueOption] = Field(min_length=2)

class DialogueScenario(BaseModel):
    id: str = Field(pattern=r"^dlg_[a-z0-9_]+$")
    packId: str
    titleEn: str
    titleSo: str
    partnerName: str
    avatarSvg: str = Field(pattern=r"^[a-z0-9_/-]+\.svg$")
    sceneSvg: str = Field(pattern=r"^[a-z0-9_/-]+\.svg$")
    turns: List[DialogueTurn] = Field(min_length=2)
    closingEn: str = Field(min_length=3)
    closingSo: str = Field(min_length=3)
    closingAudioEnHash: Optional[str] = None

class StarterItem(BaseModel):
    id: str = Field(pattern=r"^st_[a-z0-9_]+$")
    titleEn: str
    titleSo: str
    phraseEn: str
    phraseSo: str
    tipSo: str
    svgAsset: str = Field(pattern=r"^[a-z0-9_/-]+\.svg$")
    audioEnHash: Optional[str] = None
    audioSoHash: Optional[str] = None

class StreetSpeedItem(BaseModel):
    id: str = Field(pattern=r"^str_[a-z0-9_]+$")
    streetPhrase: str
    bookPhrase: str
    exampleEn: str
    exampleSo: str
    tipSo: str
    distractorEn: str
    audioBookHash: Optional[str] = None

class LessonPack(BaseModel):
    packId: str = Field(pattern=r"^pack_[a-z0-9_]+$")
    version: int = Field(ge=1)
    level: PackLevel = "L1_SENTENCE"
    kind: PackKind = "sentence_frame"
    titleEn: str
    titleSo: str
    frames: List[SentenceFrame] = []
    dialogues: List[DialogueScenario] = []
    starters: List[StarterItem] = []
    streets: List[StreetSpeedItem] = []

    @model_validator(mode="after")
    def check_content(self):
        if self.kind == "sentence_frame" and len(self.frames) == 0:
            raise ValueError("sentence_frame pack must contain frames")
        if self.kind == "dialogue" and len(self.dialogues) == 0:
            raise ValueError("dialogue pack must contain dialogues")
        if self.kind == "starter_vocab" and len(self.starters) == 0:
            raise ValueError("starter_vocab pack must contain starters")
        if self.kind == "street_speed" and len(self.streets) == 0:
            raise ValueError("street_speed pack must contain streets")
        return self
