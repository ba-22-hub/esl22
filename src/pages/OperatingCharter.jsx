const principesGauche = [
    {
        titre: "1. Laïc et équitable",
        texte: "Toute personne, quelle que soit son origine, ses convictions ou sa situation sociale, peut demander à ce que son accès à l’Epicerie Sociale en Ligne soit étudié.",
    },
    {
        titre: "2. Accès au dispositif",
        texte: "Afin de garantir une distribution équitable et respectueuse de l’habilitation à l’aide alimentaire, l’accès est réservé aux personnes, résidants sur le territoire d’action du dispositif et dont la situation a été étudiée et validée par les travailleurs sociaux.",
    },
    {
        titre: "3. Approvisionnement diversifié et de qualité",
        texte: "L’objectif de l’Epicerie Sociale en Ligne est de proposer une aide alimentaire diversifiée et de qualité. Elle s’approvisionne notamment auprès de la Banque Alimentaire qui distribue des produits issus du don, de subventions publiques, et d’achats auprès d’agriculteurs et producteurs locaux afin de favoriser les circuits courts et d’améliorer la qualité de l’alimentation proposée.",
    },
    {
        titre: "4. Participation financière symbolique",
        texte: "Une participation symbolique est demandée afin de favoriser l’implication et de participer au fonctionnement pour préserver le caractère solidaire du dispositif, organisés sous la forme d’une épicerie sociale et solidaire, une participation financière entre 10 et 30% maximum de la valeur marchande s’applique sur les produits proposés ainsi qu’une participation aux frais d’envoi.",
    },
];

const principesDroite = [
    {
        titre: "5. Lien social et participation active",
        texte: "L’objectif est d’accueillir les personnes dans un environnement respectueux et bienveillant. Les équipes veillent à créer un accueil chaleureux créateur de lien social. Les personnes accueillies sont invitées à s’impliquer dans la vie de l’organisation en étant bénévoles, en participant à des ateliers Bons gestes & bonne assiette©, ou encore en exprimant leurs besoins, notamment lors des questionnaires permettant de faire évoluer les dispositifs.",
    },
    {
        titre: "6. Confidentialité",
        texte: "Toutes les informations personnelles collectées dans le cadre de la mise en œuvre de l’aide alimentaire proposée seront traitées de manière confidentielle et dans le respect du Règlement Général de Protection des Données (RGPD).",
    },
    {
        titre: "7. Traçabilité & Hygiène et Sécurité des Aliments",
        texte: "L’Epicerie Sociale en Ligne est dotée d’un système de traçabilité des produits afin de garantir leur qualité et leur sécurité sanitaire. Les règles d’hygiène et de sécurité alimentaire sont strictement respectées et les équipes en contact avec les produits sont formées à l’Hygiène et la Sécurité des Aliments.",
    },
];

function Principe({ titre, texte }) {
    return (
        <>
            <h4 className="font-bold text-rayonblue border-b-2 border-rayonorange w-fit mb-2">{titre}</h4>
            <p className="text-sm">{texte}</p>
        </>
    );
}

function OperatingCharter() {
    return (
        <div className="bg-white lg:w-[60%] lg:ml-[20%] mb-[5%] text-justify">
            <h1 className="text-center text-rayonblue text-5xl lg:text-7xl leading-tight pt-[2%] font-bold">
                Charte de fonctionnement
            </h1>
            <div className="lg:p-32 p-2 flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                    <h3 className="text-xl font-bold text-rayonorange mb-3">Objectifs</h3>
                    <p className="mb-2">
                        En accord avec les objectifs de la Charte des Banques Alimentaires,
                        l’Epicerie Sociale en Ligne a pour objet de répondre aux besoins locaux
                        en apportant une aide alimentaire :
                    </p>
                    <ul className="space-y-2 ml-10">
                        {["Diversifiée", "De qualité", "Créatrice de lien social"].map((item) => (
                            <li key={item} className="flex items-center gap-2">
                                <span className="text-rayonorange">✔</span> {item}
                            </li>
                        ))}
                    </ul>
                </div>

                <hr className="border-2 border-rayonorange" />
                <h3 className="text-xl font-bold text-rayonorange mb-3">Les grands principes de fonctionnement</h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                    <div className="flex flex-col gap-2">
                        {principesGauche.map((p) => <Principe key={p.titre} {...p} />)}
                    </div>
                    <div className="flex flex-col gap-2">
                        {principesDroite.map((p) => <Principe key={p.titre} {...p} />)}
                    </div>
                </div>
            </div>
        </div>
    );
}

export default OperatingCharter;
